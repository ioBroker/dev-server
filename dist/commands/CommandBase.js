import path from 'node:path';
import { rimraf } from 'rimraf';
import { LocalDirectory } from './LocalDirectory.js';
import { RemoteConnection } from './RemoteConnection.js';
import { delay, getChildProcesses, readJson } from './utils.js';
export const IOBROKER_CLI = 'node_modules/iobroker.js-controller/iobroker.js';
export const IOBROKER_COMMAND = `node ${IOBROKER_CLI}`;
export const IOBROKER_CONTROLLER = 'node_modules/iobroker.js-controller/controller.js';
/**
 * TypeScript main files are run with tsx, as js-controller 8 does (`node -r tsx/cjs`), so they are transpiled the same
 * way during development and in production. tsx is installed in the profile.
 */
export const TSX_VERSION = '^4.23.16';
export const TSX_REQUIRE = '-r tsx/cjs';
/** Packages that older versions of dev-server installed in the profile to run TypeScript main files */
const OLD_TYPESCRIPT_RUNNERS = ['@alcalzone/esbuild-register', 'ts-node'];
export const HIDDEN_ADMIN_PORT_OFFSET = 12345;
export const HIDDEN_BROWSER_SYNC_PORT_OFFSET = 14345;
export const STATES_DB_PORT_OFFSET = 16345;
export const OBJECTS_DB_PORT_OFFSET = 18345;
export class CommandBase {
    owner;
    rootDir;
    profileDir;
    constructor(owner) {
        this.owner = owner;
        this.rootDir = new LocalDirectory(this.rootPath, this.log);
        if (this.owner.config?.remote) {
            this.profileDir = new RemoteConnection(this.owner.config.remote, this.log);
        }
        else {
            this.profileDir = new LocalDirectory(this.profilePath, this.log);
        }
    }
    get log() {
        return this.owner.log;
    }
    get rootPath() {
        return this.owner.rootPath;
    }
    get profilePath() {
        return this.owner.profilePath;
    }
    get adapterName() {
        return this.owner.adapterName;
    }
    get config() {
        if (!this.owner.config) {
            throw new Error('DevServer is not configured yet');
        }
        return this.owner.config;
    }
    async run() {
        await this.prepare();
        await this.doRun();
        await this.teardown();
    }
    async prepare() {
        if (this.profileDir instanceof RemoteConnection) {
            await this.profileDir.connect();
        }
    }
    teardown() {
        if (this.profileDir instanceof RemoteConnection) {
            this.profileDir.close();
        }
        return Promise.resolve();
    }
    getPort(offset) {
        return this.config.adminPort + offset;
    }
    isJSController() {
        return this.adapterName === 'js-controller';
    }
    readPackageJson() {
        return this.rootDir.readJson('package.json');
    }
    /**
     * Read and parse the io-package.json file from the adapter directory
     *
     * @returns Promise resolving to the parsed io-package.json content
     */
    readIoPackageJson() {
        return this.rootDir.readJson('io-package.json');
    }
    isTypeScriptMain(mainFile) {
        return !!(mainFile && mainFile.endsWith('.ts'));
    }
    /**
     * Make sure that tsx is installed in the profile if the adapter has a TypeScript main file.
     *
     * Profiles created by older versions of dev-server contain `@alcalzone/esbuild-register` (0.9) or `ts-node` (0.8)
     * instead; they are replaced by tsx.
     */
    async ensureTypeScriptRunner() {
        const adapterPkg = await this.readPackageJson();
        if (!this.isTypeScriptMain(adapterPkg.main)) {
            return;
        }
        const profilePkg = await this.profileDir.readJson('package.json');
        profilePkg.dependencies ??= {};
        if (profilePkg.dependencies.tsx) {
            return;
        }
        const oldRunners = OLD_TYPESCRIPT_RUNNERS.filter(name => profilePkg.dependencies[name]);
        this.log.notice(`Installing tsx to run the TypeScript adapter${oldRunners.length ? ` (replaces ${oldRunners.join(', ')})` : ''}`);
        for (const name of oldRunners) {
            delete profilePkg.dependencies[name];
        }
        profilePkg.dependencies.tsx = TSX_VERSION;
        await this.profileDir.writeJson('package.json', profilePkg);
        await this.profileDir.exec('npm install --loglevel error');
    }
    async installLocalAdapter(doInstall = true) {
        this.log.notice(`Install local iobroker.${this.adapterName}`);
        if (this.config.useSymlinks) {
            // This is the expected relative path
            const relativePath = path.relative(this.profilePath, this.rootPath);
            // Check if it is already used in package.json
            const tempPkg = await readJson(path.join(this.profilePath, 'package.json'));
            const depPath = tempPkg.dependencies?.[`iobroker.${this.adapterName}`];
            // If not, install it
            if (depPath !== relativePath) {
                await this.profileDir.exec(`npm install "${relativePath}"`);
            }
        }
        else {
            const { stdout } = await this.rootDir.getExecOutput('npm pack');
            const filename = stdout.trim();
            this.log.info(`Packed to ${filename}`);
            const fullPath = path.join(this.rootPath, filename);
            if (doInstall) {
                await this.profileDir.execWithExistingFile(fullPath, f => `npm install "${f}"`);
                await rimraf(fullPath);
            }
            else {
                await this.profileDir.execWithExistingFile(fullPath, f => `ls -la "${f}"`);
            }
        }
    }
    async buildLocalAdapter() {
        const pkg = await this.readPackageJson();
        if (pkg.scripts?.build) {
            this.log.notice(`Build iobroker.${this.adapterName}`);
            await this.rootDir.exec('npm run build');
        }
    }
    /**
     * Initialize the installed js-controller: create or migrate the objects it needs (e.g. "system.config" and the
     * views), like after an installation or an upgrade.
     *
     * Up to version 7, the install script of js-controller did this during "npm install". Version 8 no longer has
     * this script and does it only on the first start of the controller after an installation or upgrade, so the
     * CLI commands used before (e.g. "upload") fail with 'Cannot find view "system"'.
     * For older versions, it is the same command their install script ran, so running it again does no harm.
     * The existing iobroker.json is kept.
     */
    async setupController() {
        this.log.notice('Initialize js-controller');
        await this.profileDir.exec(`${IOBROKER_COMMAND} setup first`);
    }
    async uploadAdapter(name) {
        this.log.notice(`Upload iobroker.${name}`);
        await this.profileDir.exec(`${IOBROKER_COMMAND} upload ${name}`);
    }
    async exit(exitCode, signal = 'SIGINT') {
        await this.rootDir.exitChildProcesses(signal);
        await this.profileDir.exitChildProcesses(signal);
        process.exit(exitCode);
    }
    async waitForNodeChildProcess(parentPid) {
        const start = new Date().getTime();
        while (start + 2000 > new Date().getTime()) {
            try {
                const processes = await getChildProcesses(parentPid);
                const child = processes.find(p => p.COMMAND.match(/node/i));
                if (child) {
                    return parseInt(child.PID);
                }
            }
            catch (error) {
                // this is only used to show the process id, so don't fail (this method is often not awaited)
                this.log.debug(`Couldn't get the child processes of ${parentPid}: ${error}`);
                break;
            }
            await delay(100);
        }
        this.log.debug(`No node child process of ${parentPid} found, assuming parent process was reused.`);
        return parentPid;
    }
}
