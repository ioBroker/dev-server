import { execFile, execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { Socket } from 'node:net';
import { type NetworkInterfaceInfo, networkInterfaces } from 'node:os';
import { promisify } from 'node:util';
import psTree from 'ps-tree';

const execFileAsync = promisify(execFile);

export function escapeStringRegexp(value: string): string {
    // Escape characters with special meaning either inside or outside character sets.
    // Use a simple backslash escape when it’s always valid, and a `\xnn` escape when the simpler form would be disallowed by Unicode patterns’ stricter grammar.
    return value.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&').replace(/-/g, '\\x2d');
}

export async function readJson<T = any>(filePath: string): Promise<T> {
    const content = await readFile(filePath, 'utf-8');
    return JSON.parse(content) as T;
}

export async function writeJson(filePath: string, data: any): Promise<void> {
    const content = JSON.stringify(data, null, 2);
    await writeFile(filePath, content, 'utf-8');
}

/** The address on which the admin UI of dev-server listens if no other one is configured: only this computer */
export const DEFAULT_LISTEN_ADDRESS = '127.0.0.1';

/**
 * Whether a server listening on the given address can only be reached from this computer
 *
 * @param address The listen address
 */
export function isLoopbackAddress(address: string): boolean {
    return address === 'localhost' || address === '::1' || address.startsWith('127.');
}

/**
 * The URLs under which a server listening on the given address can be opened in the browser
 *
 * @param address The listen address, e.g. 127.0.0.1, 0.0.0.0 or :: for all network interfaces, or the address of one
 * @param port The port of the server
 * @param interfaces The network interfaces of this computer
 * @returns For all network interfaces the local URL first, then one for each IPv4 address of the network
 */
export function getServerUrls(
    address: string,
    port: number,
    interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(),
): string[] {
    const url = (host: string): string => `http://${host.includes(':') ? `[${host}]` : host}:${port}/`;
    if (address !== '0.0.0.0' && address !== '::') {
        return [url(address)];
    }
    const urls = [url(DEFAULT_LISTEN_ADDRESS)];
    for (const infos of Object.values(interfaces)) {
        for (const info of infos ?? []) {
            if (!info.internal && info.family === 'IPv4') {
                urls.push(url(info.address));
            }
        }
    }
    return urls;
}

export function delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

export function checkPort(port: number, host = '127.0.0.1', timeout = 1000): Promise<void> {
    return new Promise((resolve, reject) => {
        const socket = new Socket();

        const onError = (error: string): void => {
            socket.destroy();
            reject(new Error(error));
        };

        socket.setTimeout(timeout);
        socket.once('error', onError);
        socket.once('timeout', onError);
        socket.once('close', onError);

        socket.connect(port, host, () => {
            setTimeout(() => {
                resolve();
                socket.end();
            }, 100); // slight delay to ensure port is ready
        });
    });
}

/**
 * Get all descendants (children, grandchildren, ...) of a process.
 *
 * @param parentPid The process id of the parent process
 * @returns the descendants of the process
 */
export function getChildProcesses(parentPid: number): Promise<readonly psTree.PS[]> {
    if (process.platform === 'win32') {
        return getWindowsChildProcesses(parentPid);
    }
    return getPosixChildProcesses(parentPid);
}

function getPosixChildProcesses(parentPid: number): Promise<readonly psTree.PS[]> {
    return new Promise<readonly psTree.PS[]>((resolve, reject) =>
        psTree(parentPid, (err, children) => {
            if (err) {
                reject(err);
            } else {
                // fix for MacOS bug #11
                children.forEach((c: any) => {
                    if (c.COMM && !c.COMMAND) {
                        c.COMMAND = c.COMM;
                    }
                });
                resolve(children);
            }
        }),
    );
}

/**
 * PowerShell script that lists all processes as lines "<pid> <parent pid> <name>".
 * ps-tree uses wmic.exe on Windows, which no longer exists on current Windows 11 versions (see #589).
 */
const WINDOWS_PROCESS_LIST_SCRIPT =
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8; ' +
    "Get-CimInstance Win32_Process | ForEach-Object { '{0} {1} {2}' -f $_.ProcessId, $_.ParentProcessId, $_.Name }";

async function getWindowsChildProcesses(parentPid: number): Promise<readonly psTree.PS[]> {
    const { stdout } = await execFileAsync(
        'powershell.exe',
        [
            '-NoProfile',
            '-NonInteractive',
            '-EncodedCommand',
            Buffer.from(WINDOWS_PROCESS_LIST_SCRIPT, 'utf16le').toString('base64'),
        ],
        { windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
    );
    return findDescendants(parseWindowsProcessList(stdout), parentPid);
}

/**
 * Parse the output of {@link WINDOWS_PROCESS_LIST_SCRIPT}
 *
 * @param output The lines "<pid> <parent pid> <name>"
 * @returns all processes
 */
export function parseWindowsProcessList(output: string): psTree.PS[] {
    const processes: psTree.PS[] = [];
    for (const line of output.split(/\r?\n/)) {
        const match = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
        if (match) {
            processes.push({ PID: match[1], PPID: match[2], COMMAND: match[3], STAT: '' });
        }
    }
    return processes;
}

/**
 * Find all descendants of a process
 *
 * @param processes All processes
 * @param parentPid The process id of the parent process
 * @returns the children, grandchildren, ... of the process
 */
export function findDescendants(processes: readonly psTree.PS[], parentPid: number): psTree.PS[] {
    const descendants: psTree.PS[] = [];
    const seen = new Set<string>([String(parentPid)]);
    const queue = [String(parentPid)];
    while (queue.length > 0) {
        const pid = queue.shift();
        for (const p of processes) {
            if (p.PPID === pid && !seen.has(p.PID)) {
                seen.add(p.PID);
                descendants.push(p);
                queue.push(p.PID);
            }
        }
    }
    return descendants;
}

/**
 * Windows only: terminate a process and all its descendants.
 *
 * On Windows, killing a process (with any signal) terminates only this process, not its children.
 * This would leave e.g. the processes started by "npm run ..." (through cmd.exe) running.
 *
 * @param pid The process id of the root of the process tree
 */
export function killProcessTreeSync(pid: number): void {
    try {
        execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } catch {
        // the process doesn't exist anymore
    }
}
