import { before, describe, it } from 'mocha';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
    findDescendants,
    getChildProcesses,
    killProcessTreeSync,
    parseWindowsProcessList,
} from '../../dist/commands/utils.js';

const isAlive = pid => {
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
};

describe('process tree', () => {
    describe('parseWindowsProcessList', () => {
        it('parses "<pid> <parent pid> <name>" lines', () => {
            const output = '\r\n4 0 System\r\n1200 900 cmd.exe\r\n1300 1200 node.exe\r\n1400 1300 Code Helper.exe\r\n';
            assert.deepEqual(parseWindowsProcessList(output), [
                { PID: '4', PPID: '0', COMMAND: 'System', STAT: '' },
                { PID: '1200', PPID: '900', COMMAND: 'cmd.exe', STAT: '' },
                { PID: '1300', PPID: '1200', COMMAND: 'node.exe', STAT: '' },
                { PID: '1400', PPID: '1300', COMMAND: 'Code Helper.exe', STAT: '' },
            ]);
        });

        it('ignores lines that are no process', () => {
            assert.deepEqual(parseWindowsProcessList('WARNING: something\n\n  \n'), []);
        });
    });

    describe('findDescendants', () => {
        const processes = parseWindowsProcessList(
            ['1 0 init', '10 1 cmd.exe', '11 10 node.exe', '12 11 esbuild.exe', '13 10 conhost.exe', '20 1 other'].join(
                '\n',
            ),
        );

        it('returns children and grandchildren, but not the process itself or unrelated ones', () => {
            assert.deepEqual(
                findDescendants(processes, 10).map(p => p.PID),
                ['11', '13', '12'],
            );
        });

        it('returns nothing for a process without children', () => {
            assert.deepEqual(findDescendants(processes, 20), []);
        });

        it('does not loop forever on cyclic parent ids (reused process ids)', () => {
            const cyclic = parseWindowsProcessList('30 31 a.exe\n31 30 b.exe');
            assert.deepEqual(
                findDescendants(cyclic, 30).map(p => p.PID),
                ['31'],
            );
        });
    });

    describe('on Windows', function () {
        this.timeout(30000);

        before(function () {
            if (process.platform !== 'win32') {
                this.skip();
            }
        });

        it('finds the processes started through cmd.exe and terminates the whole tree', async () => {
            const proc = spawn('ping -n 60 127.0.0.1', { shell: true, stdio: 'ignore' });
            await new Promise(resolve => setTimeout(resolve, 1000));

            const children = await getChildProcesses(proc.pid);
            const ping = children.find(c => /ping/i.test(c.COMMAND));
            assert.ok(ping, `ping.exe not found in ${JSON.stringify(children)}`);

            killProcessTreeSync(proc.pid);
            await new Promise(resolve => setTimeout(resolve, 500));
            assert.equal(isAlive(proc.pid), false, 'cmd.exe is still running');
            assert.equal(isAlive(parseInt(ping.PID)), false, 'ping.exe is still running');

            // the process is gone now, this must not throw
            killProcessTreeSync(proc.pid);
        });
    });
});
