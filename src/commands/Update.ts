import { CommandBase } from './CommandBase.js';

export class Update extends CommandBase {
    protected async doRun(): Promise<void> {
        this.log.notice('Updating everything...');

        if (!this.config.useSymlinks) {
            this.log.notice('Building local adapter.');
            await this.buildLocalAdapter();
            await this.installLocalAdapter(false); //do not install, keep .tgz file.
        }

        await this.profileDir.exec('npm update --loglevel error');

        // profiles of older versions of dev-server have another package to run TypeScript
        await this.ensureTypeScriptRunner();

        if (this.isJSController()) {
            await this.installLocalAdapter();
        }

        // "npm update" may have installed a new version of js-controller, which has to be set up before the
        // following commands (js-controller 8 does it itself only when the controller starts)
        await this.setupController();

        await this.uploadAdapter('admin');

        if (!this.isJSController()) {
            await this.installLocalAdapter();
            await this.uploadAdapter(this.adapterName);
        }

        this.log.box(`dev-server was successfully updated.`);
    }
}
