import { afterEach, describe, it } from 'mocha';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { IOBROKER_COMMAND } from '../dist/commands/CommandBase.js';
import { Setup } from '../dist/commands/Setup.js';

describe('controller initialization during setup', () => {
    let profilePath;

    afterEach(async () => {
        if (profilePath) {
            await rm(profilePath, { recursive: true, force: true });
        }
    });

    async function createSetup(adapterName, backupFile, failSetup = false) {
        profilePath = await mkdtemp(path.join(tmpdir(), 'dev-server-setup-'));
        const events = [];
        const owner = {
            adapterName,
            rootPath: profilePath,
            profilePath,
            config: { adminPort: 8081, useSymlinks: false },
            log: { notice() {}, debug() {}, info() {} },
        };
        const setup = new Setup(owner, 8081, { 'iobroker.js-controller': 'latest' }, backupFile, false, false);
        setup.profileDir = {
            async exec(command) {
                events.push(command);
                if (failSetup && command === `${IOBROKER_COMMAND} setup first`) {
                    throw new Error('setup failed');
                }
            },
            async execWithExistingFile(file, commandBuilder) {
                events.push(commandBuilder(file));
            },
        };
        setup.readPackageJson = async () => ({});
        setup.readIoPackageJson = async () => ({ common: {} });
        setup.verifyIgnoreFiles = async () => {};
        setup.installDependencies = async () => events.push('install dependencies');
        setup.installLocalAdapter = async () => events.push('install local adapter');
        setup.uploadAdapter = async name => events.push(`upload ${name}`);
        setup.hasAdapterInstance = async () => true;
        setup.updateObject = async () => {};
        return { setup, events };
    }

    it('initializes an installed controller before restoring a backup and uploading adapters', async () => {
        const backupFile = path.join(tmpdir(), 'backup.tar.gz');
        const { setup, events } = await createSetup('example', backupFile);
        await setup.setupDevServer();
        assert.deepEqual(events, [
            'install dependencies',
            `${IOBROKER_COMMAND} setup first`,
            `${IOBROKER_COMMAND} restore "${backupFile}"`,
            'upload admin',
            'install local adapter',
            'upload example',
        ]);
    });

    it('installs a local controller before initializing it', async () => {
        const { setup, events } = await createSetup('js-controller');
        await setup.setupDevServer();
        assert.deepEqual(events, [
            'install dependencies',
            'install local adapter',
            `${IOBROKER_COMMAND} setup first`,
            'upload admin',
        ]);
    });

    it('stops setup if controller initialization fails', async () => {
        const { setup, events } = await createSetup('example', undefined, true);
        await assert.rejects(setup.setupDevServer(), /setup failed/);
        assert.deepEqual(events, ['install dependencies', `${IOBROKER_COMMAND} setup first`]);
    });
});
