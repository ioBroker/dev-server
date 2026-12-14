import { afterEach, describe, it } from 'mocha';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { IOBROKER_COMMAND } from '../../dist/commands/CommandBase.js';
import { Setup } from '../../dist/commands/Setup.js';
import { Update } from '../../dist/commands/Update.js';

// js-controller 8 no longer runs "setup first" in its install script, so dev-server has to do it
// after installing or updating js-controller and before using any other ioBroker command.
const SETUP_FIRST = `${IOBROKER_COMMAND} setup first`;

describe('js-controller initialization', () => {
    let profilePath;

    afterEach(async () => {
        if (profilePath) {
            await rm(profilePath, { recursive: true, force: true });
            profilePath = undefined;
        }
    });

    async function createOwner(adapterName) {
        profilePath = await mkdtemp(path.join(tmpdir(), 'dev-server-test-'));
        return {
            adapterName,
            rootPath: profilePath,
            profilePath,
            tempPath: profilePath,
            profileName: 'default',
            config: { adminPort: 8081, useSymlinks: false },
            log: { notice() {}, debug() {}, info() {}, box() {} },
        };
    }

    /** Replace everything that would run a command with a fake that records the call */
    function mockCommands(command, events, failingCommand) {
        command.profileDir = {
            async exec(cmd) {
                events.push(cmd);
                if (cmd === failingCommand) {
                    throw new Error(`${cmd} failed`);
                }
            },
            async execWithExistingFile(file, commandBuilder) {
                events.push(commandBuilder(file));
            },
        };
        command.readPackageJson = async () => ({ main: 'main.js' });
        command.readIoPackageJson = async () => ({ common: {} });
        command.buildLocalAdapter = async () => {};
        command.installLocalAdapter = async (doInstall = true) => {
            if (doInstall) {
                events.push('install local adapter');
            }
        };
        command.uploadAdapter = async name => events.push(`upload ${name}`);
    }

    async function runSetup(adapterName, { backupFile, failingCommand, events = [] } = {}) {
        const owner = await createOwner(adapterName);
        const setup = new Setup(
            owner,
            8081,
            { 'iobroker.js-controller': 'latest', 'iobroker.admin': 'latest' },
            backupFile,
            false,
            false,
        );
        mockCommands(setup, events, failingCommand);
        setup.verifyIgnoreFiles = async () => {};
        setup.installDependencies = async () => events.push('install dependencies');
        setup.hasAdapterInstance = async () => true;
        setup.updateObject = async () => {};
        await setup.setupDevServer();
        return events;
    }

    async function runUpdate(adapterName) {
        const owner = await createOwner(adapterName);
        const update = new Update(owner);
        const events = [];
        mockCommands(update, events);
        await update.doRun();
        return events;
    }

    describe('setup', () => {
        it('initializes js-controller after installing it and before uploading admin', async () => {
            const events = await runSetup('example');
            assert.deepEqual(events, [
                'install dependencies',
                SETUP_FIRST,
                'upload admin',
                'install local adapter',
                'upload example',
            ]);
        });

        it('initializes js-controller before restoring a backup', async () => {
            const backupFile = path.join(tmpdir(), 'backup.tar.gz');
            const events = await runSetup('example', { backupFile });
            assert.deepEqual(events, [
                'install dependencies',
                SETUP_FIRST,
                `${IOBROKER_COMMAND} restore "${backupFile}"`,
                'upload admin',
                'install local adapter',
                'upload example',
            ]);
        });

        it('installs the local js-controller before initializing it (js-controller development)', async () => {
            const events = await runSetup('js-controller');
            assert.deepEqual(events, ['install dependencies', 'install local adapter', SETUP_FIRST, 'upload admin']);
        });

        it('stops if the initialization fails', async () => {
            const events = [];
            await assert.rejects(runSetup('example', { failingCommand: SETUP_FIRST, events }), /setup first failed/);
            assert.deepEqual(events, ['install dependencies', SETUP_FIRST]);
        });
    });

    describe('update', () => {
        it('initializes js-controller after "npm update" and before uploading admin', async () => {
            const events = await runUpdate('example');
            assert.deepEqual(events, [
                'npm update --loglevel error',
                SETUP_FIRST,
                'upload admin',
                'install local adapter',
                'upload example',
            ]);
        });

        it('installs the local js-controller before initializing it (js-controller development)', async () => {
            const events = await runUpdate('js-controller');
            assert.deepEqual(events, [
                'npm update --loglevel error',
                'install local adapter',
                SETUP_FIRST,
                'upload admin',
            ]);
        });
    });
});
