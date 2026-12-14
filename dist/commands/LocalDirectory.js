import * as cp from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { delay, getChildProcesses, killProcessTreeSync, readJson, writeJson } from './utils.js';
function isRunning(proc) {
    return proc.exitCode === null && proc.signalCode === null;
}
export class LocalDirectory {
    directory;
    log;
    childProcesses = [];
    killedProcesses = new WeakSet();
    constructor(directory, log) {
        this.directory = directory;
        this.log = log;
    }
    readFile(relPath) {
        return readFile(path.join(this.directory, relPath), { encoding: 'utf-8' });
    }
    writeFile(relPath, data) {
        return writeFile(path.join(this.directory, relPath), data, { encoding: 'utf-8' });
    }
    readJson(relPath) {
        return readJson(path.join(this.directory, relPath));
    }
    async writeJson(relPath, data) {
        return writeJson(path.join(this.directory, relPath), data);
    }
    async copyFileTo(src, dest) {
        await copyFile(src, path.join(this.directory, dest));
    }
    exists(relPath) {
        return Promise.resolve(existsSync(path.join(this.directory, relPath)));
    }
    async unlink(relPath) {
        const fullPath = path.join(this.directory, relPath);
        await unlink(fullPath);
    }
    exec(command) {
        this.log.debug(`${this.directory}> ${command}`);
        cp.execSync(command, { cwd: this.directory, stdio: 'inherit' });
        return Promise.resolve();
    }
    async execWithExistingFile(fullPath, commandBuilder) {
        await this.exec(commandBuilder(fullPath));
    }
    async execWithNewFile(fullPath, commandBuilder) {
        await this.exec(commandBuilder(fullPath));
    }
    getExecOutput(command) {
        this.log.debug(`${this.directory}> ${command}`);
        return new Promise((resolve, reject) => {
            this.childProcesses.push(cp.exec(command, { cwd: this.directory, encoding: 'ascii' }, (err, stdout, stderr) => {
                if (err) {
                    reject(err);
                }
                else {
                    resolve({ stdout, stderr });
                }
            }));
        });
    }
    async spawn(command, args, onExit) {
        const proc = await this.spawnProcess(command, args);
        proc.on('exit', async (code) => {
            await onExit(code ?? -1);
        });
        return proc.pid ?? null;
    }
    async spawnAndAwaitOutput(command, args, awaitMsg, options) {
        const proc = await this.spawnProcess(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
        return new Promise((resolve, reject) => {
            const handleStream = (isStderr) => (data) => {
                let str = data.toString('utf-8');
                // eslint-disable-next-line no-control-regex
                str = str.replace(/\x1Bc/, ''); // filter the "clear screen" ANSI code (used by tsc)
                if (str) {
                    str = str.trimEnd();
                    if (isStderr) {
                        console.error(str);
                    }
                    else {
                        console.log(str);
                    }
                }
                if (typeof awaitMsg === 'string') {
                    if (str.includes(awaitMsg)) {
                        resolve(proc);
                    }
                }
                else if (typeof awaitMsg === 'function') {
                    if (awaitMsg(str)) {
                        resolve(proc);
                    }
                }
                else {
                    if (awaitMsg.test(str)) {
                        resolve(proc);
                    }
                }
            };
            proc.stdout?.on('data', handleStream(false));
            proc.stderr?.on('data', handleStream(true));
            proc.on('exit', code => reject(new Error(`Exited with ${code}`)));
            process.on('SIGINT', () => {
                this.killProcess(proc, 'SIGINT');
                reject(new Error('SIGINT'));
            });
        });
    }
    spawnProcess(command, args, options) {
        return new Promise((resolve, reject) => {
            let processSpawned = false;
            this.log.debug(`${this.directory}> ${command} ${args.join(' ')}`);
            const proc = cp.spawn(command, args, {
                stdio: ['ignore', 'inherit', 'inherit'],
                cwd: this.directory,
                ...options,
            });
            this.childProcesses.push(proc);
            let alive = true;
            proc.on('spawn', () => {
                processSpawned = true;
                resolve(proc);
            });
            proc.on('error', err => {
                this.log.error(`Could not spawn ${command}: ${err}`);
                if (!processSpawned) {
                    reject(err);
                }
            });
            proc.on('exit', () => (alive = false));
            process.on('exit', () => alive && this.killProcess(proc, 'SIGINT'));
        });
    }
    async exitChildProcesses(signal = 'SIGINT') {
        if (process.platform === 'win32') {
            // Windows has no signals: every kill terminates the process immediately, so there is no reason to wait
            this.childProcesses.forEach(p => this.killProcess(p, 'SIGKILL'));
            return;
        }
        const childPids = this.childProcesses.map(p => p.pid).filter(p => !!p);
        const tryKill = (pid, signal) => {
            try {
                process.kill(pid, signal);
            }
            catch {
                // ignore
            }
        };
        try {
            const children = await Promise.all(childPids.map(pid => getChildProcesses(pid)));
            children.forEach(ch => ch.forEach(c => tryKill(parseInt(c.PID), signal)));
        }
        catch (error) {
            this.log.error(`Couldn't kill grand-child processes: ${error}`);
        }
        if (childPids.length) {
            childPids.forEach(pid => tryKill(pid, signal));
            if (signal !== 'SIGKILL') {
                // first try SIGINT and give it 5s to exit itself before killing the processes left
                await delay(5000);
                return this.exitChildProcesses('SIGKILL');
            }
        }
    }
    sendSigIntToChildProcesses() {
        this.childProcesses.forEach(p => this.killProcess(p, 'SIGINT'));
    }
    /**
     * Stop a child process, if it is still running (the process id of a finished one may belong to another process).
     *
     * On Windows, its descendants are terminated as well: there, a kill (with any signal) terminates only the
     * process itself, e.g. only cmd.exe of a command started with "shell: true", and its children would keep running.
     */
    killProcess(proc, signal) {
        if (!isRunning(proc) || this.killedProcesses.has(proc)) {
            return;
        }
        if (process.platform === 'win32' && proc.pid) {
            killProcessTreeSync(proc.pid);
            this.killedProcesses.add(proc);
        }
        else {
            proc.kill(signal);
        }
    }
}
