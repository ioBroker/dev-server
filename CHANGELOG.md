# Changelog

<!--
    Placeholder for the next version (at the beginning of the line):
    ## **WORK IN PROGRESS**
 -->
## **WORK IN PROGRESS**

- (GermanBluefox) Update http-proxy-middleware to 4 (uses `createProxyMiddleware` with `pathFilter` instead of the removed legacy API), source-map to 0.8 and `@iobroker/eslint-config` to 2.3.4
- (GermanBluefox) Require Node.js >=22.15.0 (was >=22.13.0), as http-proxy-middleware 4 does
- (GermanBluefox) Run TypeScript main files with tsx instead of `@alcalzone/esbuild-register`, as js-controller 8 does: its esbuild 0.11 could not transpile current TypeScript (e.g. `import { type X }` or `satisfies`) and did not start with npm 12. `watch` and `update` replace it (or ts-node) in existing profiles (#612)
- (GermanBluefox) Fix TypeScript main files with `--symlinks`: the TypeScript runner was not found, as Node.js looks for it next to the adapter instead of in the profile
- (GermanBluefox) `watch` keeps the instance of the adapter disabled: once it was enabled (e.g. with the start button in admin), js-controller started the adapter a second time, in every following `watch` run as well (#613)
- (GermanBluefox) `watch` restarts the adapter again when its configuration is changed in admin: current admin versions send the change only to clients that subscribed to it
- (GermanBluefox) Add `--listen <address>` to `setup`, `run`, `watch` and `debug`: since 0.9 the admin UI was only available on 127.0.0.1, now it can be opened from other computers again, e.g. with `--listen 0.0.0.0` when dev-server runs in a VM or container (#624)
- (GermanBluefox) The internal port of browser-sync listens on 127.0.0.1 only, as the README says for all ports: it was reachable from the network and listed the files of the `admin` directory

## 0.9.1 (2026-12-14)

- (Garfonso) Allow the install scripts of js-controller and esbuild with npm >= 12, otherwise the database is not initialized during setup and TypeScript adapters cannot be started
- (GermanBluefox) Update dependencies: `@iobroker/testing` 6, chalk 6, boxen 9, mocha 12, axios, ws, yargs, nodemon and others; GitHub Actions to v7

## 0.9.0 (2026-12-14)

- (Garfonso) Restore the shebang of the CLI entry point, the command failed when installed from git or via npm link
- (@Apollon77/@copilot) **BREAKING:** Require Node.js >=22.13.0 (was >=16.0.0)
- (Garfonso) Test on Node.js 22, 24 and 26 in CI; Node.js 20 is dropped because current ioBroker.admin requires >=22.19.0
- (GermanBluefox) Initialize js-controller with "setup first" during `setup` and `update`: js-controller 8 no longer does this in its install script, so `setup` failed with 'Cannot find view "system"'
- (oweitman/Apollon77) Update chokidar and express
- (@Apollon77/@copilot) Switch from ts-node to @alcalzone/esbuild-register for TypeScript support to fix conflicts with Node.js experimental TypeScript features
- (@Apollon77/@copilot) Added support for dynamic reloads for adapters using both jsonConfig and custom tabs simultaneously
- (GermanBluefox) Read the admin UI types from `common.adminUI` (was `adminUi`, so the tab of jsonConfig adapters was not detected) and wait for the first finished vite build of `watch:react` instead of its "watching for file changes" message
- (UncleSamSwiss) Add support for remote setup via SSH
- (GermanBluefox) Fix `watch` on Windows without wmic.exe (removed in Windows 11 24H2): child processes are found with PowerShell/CIM and stopped with their whole process tree, so no adapter, tsc or esbuild processes are left running (#589)

## 0.8.0 (2025-09-20)

- (@Apollon77/@copilot) Fix git repository check to prevent errors in non-git directories
- (@Apollon77/@copilot) Fix version check to honor npm "latest" tag instead of jsDelivr
- (@Apollon77/@copilot) Add support for TypeScript-only adapters where main field points to .ts files
- (@Apollon77/@copilot) Add support for TypeScript-only adapters where main field points to .ts files
- (@Apollon77/@copilot) Add --no-browser-sync flag to run and watch commands for environments where BrowserSync causes issues
- (@Apollon77/@bolliy) Add support for ESM modules with .mjs file extensions

## 0.7.8 (2025-01-29)

- (@GermanBluefox) chokidar reverted to 3.6.0

## 0.7.7 (2025-01-27)

- (@GermanBluefox) nodemon reverted to 3.1.0

## 0.7.6 (2025-01-25)

- (@GermanBluefox) Packages were updated

## 0.7.3 (2024-05-02)

- (foxriver76) set `activeRepo` as an array as it is intended

## 0.7.2 (2024-03-26)

- (stevenengland) Add support for jsonConfig json5 files hot reload

## 0.7.1 (2023-11-09)

- (Apollon77) downgrade boxen again to fix problems with it

## 0.7.0 (2023-11-09)

- (AlCalzone/Garfonso) symlink the local adapter instead of pack/install on each change
- (Apollon77) Update dependencies

## 0.6.0 (2022-10-02)

- (Apollon77) Add option --doNotWatch for "watch" mode to ignore changes on defined files or locations
- (Apollon77/kleinOr) Set several other system settings on "setup" call like the location, currency, language and temperature unit that they are not empty
- (Apollon77) Only send SIGINT on exit first and then SIGKILL after 5 seconds if not yet exited to allow clean shutdown of all components
- (Apollon77) Make sure initial file sync is finished before starting adapter (incl. a short static delay to make sure all is persisted before start watching)
- (Apollon77) Wait that js-controller DB ports are available before starting adapter
- (Apollon77) User 127.0.0.1 instead of localhost to avoid DNS lookup issues with Node.js 18 (looks up IPv6 by default)

## 0.5.0 (2022-04-29)

- (UncleSamSwiss) Added support for JSON config UI (#164)
- (UncleSamSwiss) `dev-server watch` works again for the latest `@iobroker/adapter-dev`
- (UncleSamSwiss) `dev-server watch` and `debug` support `--noInstall` which won't build/install the adapter
- (UncleSamSwiss) js-controller is now always started with inspector on port 9228 (#150)
- (UncleSamSwiss) Improvements during `dev-server setup` (#114, #201)

## 0.4.1 (2022-04-29)

- (UncleSamSwiss) Fixed warnings when debugging "old-style" React adapters like ioBroker.javascript
- (AlCalzone) Fixed `dev-server watch` not continuing when using `@iobroker/adapter-dev` to compile React

## 0.4.0 (2021-07-06)

- (UncleSamSwiss) Changed default log level to `debug` and adapter repo to `beta` (#74)
- (UncleSamSwiss) Added verification of .npmignore and .gitignore (#46)
- (UncleSamSwiss) Restarting adapter with `watch` when adapter config changes (#47)
- (UncleSamSwiss) Running "npm run build" before installing the adapter (#77)
- (UncleSamSwiss) Fixed bug that "watch" wasn't syncing files upon start-up, but only when they changed (this was causing issues with sourcemaps).
- (UncleSamSwiss) Added `--noStart` option to `watch`, this allows to start the adapter from an IDE afterwards

## 0.3.0 (2021-05-13)

- (AlCalzone & UncleSamSwiss) Added support for debugging `js-controller` (including `watch` and `debug --wait`)

## 0.2.1 (2021-05-05)

- (UncleSamSwiss) Fixed issue with `dev-server update` not properly updating admin

## 0.2.0 (2021-05-05)

- (UncleSamSwiss) **Breaking Change:** it is no longer possible to use `dev-server` without providing a command. Use `dev-server run` for the same behavior as before.
- (AlCalzone) Made build script handling more flexible (#23)
- (UncleSamSwiss) Added support for different profiles (#39)
- (UncleSamSwiss) Added possibility to create a backup (#28)
- (UncleSamSwiss) Added possibility to restore a backup file during `dev-server setup` (#28)
- (UncleSamSwiss) Added automatic installation of adapter dependencies (#8)
- (UncleSamSwiss) Added version check when starting dev-server
- (UncleSamSwiss) Added option to specify the ioBroker.admin version to use

## 0.1.4 (2021-04-14)

- (UncleSamSwiss) Fixed issue with bash reusing the process instead of creating a child

## 0.1.3 (2021-04-01)

- (UncleSamSwiss) Disabled license info dialog at first start-up (#10)
- (UncleSamSwiss) Fixed issue on MacOS about "COMMAND" property (#11)
- (UncleSamSwiss) Fixed issue where error output from parcel (or tsc) would kill the application

## 0.1.2 (2021-02-25)

- (UncleSamSwiss) Fixed automatic NPM deployment.

## 0.1.1 (2021-02-25)

- (UncleSamSwiss) Added release script and GitHub actions integration.
- (UncleSamSwiss) Added dependabot checking and auto-merging.
- (UncleSamSwiss) Updated to the latest dependencies.

### 0.1.0

- (UncleSamSwiss) Initial version
