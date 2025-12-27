'use strict';
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const assetdb = __importStar(require("@cocos/asset-db"));
const events_1 = __importDefault(require("events"));
const fs_extra_1 = require("fs-extra");
const path_1 = require("path");
const console_1 = require("../../base/console");
const utils_1 = require("../utils");
const plugin_1 = __importDefault(require("./plugin"));
const asset_handler_1 = __importDefault(require("./asset-handler"));
const i18n_1 = __importDefault(require("../../base/i18n"));
const utils_2 = __importDefault(require("../../base/utils"));
const asset_config_1 = __importDefault(require("../asset-config"));
const asset_handler_2 = require("../asset-handler");
const scripting_1 = __importDefault(require("../../scripting"));
const asset_db_interop_1 = require("../../scripting/packer-driver/asset-db-interop");
const asset_1 = require("@cocos/asset-db/libs/asset");
const AssetDBPriority = {
    internal: 99,
    assets: 98,
};
/**
 * 总管理器，管理整个资源进程的启动流程、以及一些子管理器的启动流程
 */
class AssetDBManager extends events_1.default {
    assetDBMap = {};
    globalInternalLibrary = false;
    hasPause = false;
    startPause = false;
    get isPause() {
        // return this.hasPause || this.startPause;
        return false;
    }
    ready = false;
    waitPauseHandle;
    waitPausePromiseTask;
    state = 'free';
    assetDBInfo = {};
    waitingTaskQueue = [];
    waitingRefreshAsset = [];
    autoRefreshTimer;
    get assetBusy() {
        return this.assetBusyTask.size > 0;
    }
    reimportCheck = false;
    assetBusyTask = new Set();
    pluginManager = plugin_1.default;
    assetHandlerManager = asset_handler_1.default;
    static useCache = false;
    static libraryRoot;
    static tempRoot;
    get free() {
        return this.ready && !this.isPause && this.state !== 'free' && !this.assetBusy;
    }
    /**
     * 初始化，需要优先调用
     * @param 资源配置信息
     */
    async init() {
        const { assetDBList, flagReimportCheck, libraryRoot, tempRoot, restoreAssetDBFromCache } = asset_config_1.default.data;
        if (!assetDBList.length) {
            throw new Error(i18n_1.default.t('assets.init.no_asset_db_list'));
        }
        AssetDBManager.libraryRoot = libraryRoot;
        AssetDBManager.tempRoot = tempRoot;
        AssetDBManager.useCache = restoreAssetDBFromCache;
        assetDBList.forEach((info) => {
            this.assetDBInfo[info.name] = patchAssetDBInfo(info);
        });
        // TODO 版本升级资源应该只认自身记录的版本号
        // if (AssetDBManager.useCache && Project.info.version !== Project.info.lastVersion) {
        //     AssetDBManager.useCache = false;
        //     console.log(i18n.t('assets.restoreAssetDBFromCacheInValid.upgrade'));
        // }
        if (AssetDBManager.useCache && !(0, fs_extra_1.existsSync)(AssetDBManager.libraryRoot)) {
            AssetDBManager.useCache = false;
            console.log(i18n_1.default.t('assets.restore_asset_d_b_from_cache_in_valid.no_library_path'));
        }
        await this.pluginManager.init();
        await this.assetHandlerManager.init();
        this.reimportCheck = flagReimportCheck;
    }
    /**
     * 启动数据库入口
     */
    async start() {
        console_1.newConsole.trackTimeStart('assets:start-database');
        if (AssetDBManager.useCache) {
            await this._startFromCache();
        }
        else {
            // await this._start();
            await this._startDirectly();
        }
        await afterStartDB(this.assetDBInfo);
        this.ready = true;
        console_1.newConsole.trackTimeEnd('asset-db:start-database', { output: true });
        // 性能测试: 资源冷导入
        console_1.newConsole.trackTimeEnd('asset-db:ready', { output: true });
        this.emit('assets:ready');
        // TODO 不是常驻模式，则无需开启，启动成功后，开始加载尚未注册的资源处理器
        // this.assetHandlerManager.activateRegisterAll();
        this.step();
        // TODO 启动成功后开始再去做一些日志缓存清理
    }
    /**
     * 首次启动数据库
     */
    async _start() {
        console_1.newConsole.trackMemoryStart('assets:worker-init: preStart');
        const assetDBNames = Object.keys(this.assetDBInfo).sort((a, b) => (AssetDBPriority[b] || 0) - (AssetDBPriority[a] || 0));
        const startupDatabaseQueue = [];
        for (const assetDBName of assetDBNames) {
            const db = await this._createDB(this.assetDBInfo[assetDBName]);
            const waitingStartupDBInfo = await this._preStartDB(db);
            startupDatabaseQueue.push(waitingStartupDBInfo);
        }
        console_1.newConsole.trackMemoryEnd('asset-db:worker-init: preStart');
        console_1.newConsole.trackMemoryStart('assets:worker-init: startup');
        for (let i = 0; i < startupDatabaseQueue.length; i++) {
            const startupDatabase = startupDatabaseQueue[i];
            await this._startupDB(startupDatabase);
        }
        console_1.newConsole.trackMemoryEnd('asset-db:worker-init: startup');
    }
    /**
     * 直接启动数据库
     */
    async _startDirectly() {
        const assetDBNames = Object.keys(this.assetDBInfo).sort((a, b) => (AssetDBPriority[b] || 0) - (AssetDBPriority[a] || 0));
        for (const assetDBName of assetDBNames) {
            await this.startDB(this.assetDBInfo[assetDBName]);
        }
    }
    /**
     * 从缓存启动数据库，如果恢复失败会回退到原始的启动流程
     */
    async _startFromCache() {
        console.debug('try start all assetDB from cache...');
        const assetDBNames = Object.keys(this.assetDBInfo).sort((a, b) => (AssetDBPriority[b] || 0) - (AssetDBPriority[a] || 0));
        for (const assetDBName of assetDBNames) {
            const db = await this._createDB(this.assetDBInfo[assetDBName]);
            if ((0, fs_extra_1.existsSync)(db.cachePath)) {
                try {
                    await db.startWithCache();
                    this.assetDBInfo[assetDBName].state = 'startup';
                    this.emit('db-started', db);
                    console.debug(`start db ${assetDBName} with cache success`);
                    this.emit('assets:db-ready', assetDBName);
                    continue;
                }
                catch (error) {
                    console.error(error);
                    console.warn(`start db ${assetDBName} with cache failed, try to start db ${assetDBName} without cache`);
                }
            }
            // 没有正常走完缓存恢复，走普通的启动流程
            const waitingStartupDBInfo = await this._preStartDB(db);
            await this._startupDB(waitingStartupDBInfo);
        }
    }
    isBusy() {
        for (const name in this.assetDBMap) {
            if (!this.assetDBMap[name]) {
                continue;
            }
            const db = this.assetDBMap[name];
            if (db.assetProgressInfo.wait > 0) {
                return true;
            }
        }
        return false;
    }
    hasDB(name) {
        return !!this.assetDBMap[name];
    }
    async startDB(info) {
        if (this.hasDB(info.name)) {
            return;
        }
        await this._createDB(info);
        await this._startDB(info.name);
        this.emit('assets:db-ready', info.name);
    }
    /**
     * 将一个绝对路径，转成 url 地址
     * @param path
     * @param dbName 可选
     */
    path2url(path, dbName) {
        // 否则会出现返回 'db://internal/../../../../../db:/internal' 的情况
        if (path === `db://${dbName}`) {
            return path;
        }
        let database;
        if (!dbName) {
            database = Object.values(assetDBManager.assetDBMap).find((db) => utils_2.default.Path.contains(db.options.target, path));
        }
        else {
            database = assetDBManager.assetDBMap[dbName];
        }
        if (!database) {
            console.error(`Can not find asset db with asset path: ${path}`);
            return path;
        }
        // 将 windows 上的 \ 转成 /，统一成 url 格式
        let _path = (0, path_1.relative)(database.options.target, path);
        _path = _path.replace(/\\/g, '/');
        return `db://${database.options.name}/${_path}`;
    }
    async _createDB(info) {
        (0, fs_extra_1.ensureDirSync)(info.library);
        (0, fs_extra_1.ensureDirSync)(info.temp);
        // TODO 目标数据库地址为空的时候，其实无需走后续完整的启动流程，可以考虑优化
        (0, fs_extra_1.ensureDirSync)(info.target);
        info.flags = {
            reimportCheck: this.reimportCheck,
        };
        const db = assetdb.create(info);
        this.assetDBMap[info.name] = db;
        db.importerManager.find = async (asset) => {
            const importer = await this.assetHandlerManager.findImporter(asset, true);
            if (importer) {
                return importer;
            }
            const newImporter = await this.assetHandlerManager.getDefaultImporter(asset);
            return newImporter || importer;
        };
        this.emit('db-created', db);
        console.debug(`create db ${info.name} success in ${info.library}`);
        // 初始化一些脚本需要的数据库信息
        scripting_1.default.updateDatabases({ dbID: info.name, target: info.target }, asset_db_interop_1.DBChangeType.add);
        return db;
    }
    /**
     * 预启动 db, 需要与 _startupDB 搭配使用，请勿单独调用
     * @param db
     * @returns
     */
    async _preStartDB(db) {
        const hooks = {
            afterScan,
        };
        // HACK 目前因为一些特殊的导入需求，将 db 启动流程强制分成了两次
        return await new Promise(async (resolve, reject) => {
            const handleInfo = {
                name: db.options.name,
                afterPreImportResolve: () => {
                    console.error(`Start database ${db.options.name} failed!`);
                    // 防止意外情况下，资源进程卡死无任何信息
                    handleInfo.finish && handleInfo.finish();
                },
            };
            // HACK 1/3 启动数据库时，不导入全部资源，先把预导入资源导入完成后进入等待状态
            hooks.afterPreImport = async () => {
                await afterPreImport(db);
                console.debug(`PreImport db ${db.options.name} success`);
                resolve(handleInfo);
                return new Promise((resolve) => {
                    handleInfo.afterPreImportResolve = resolve;
                });
            };
            hooks.afterStart = () => {
                handleInfo.finish && handleInfo.finish();
            };
            db.start({
                hooks,
            }).catch((error) => {
                reject(error);
            });
            this.assetDBInfo[db.options.name].state = 'start';
        });
    }
    /**
     * 完全启动之前预启动的 db ，请勿单独调用
     * @param startupDatabase
     */
    async _startupDB(startupDatabase) {
        console.debug(`Start up the '${startupDatabase.name}' database...`);
        console_1.newConsole.trackTimeStart(`asset-db: startup '${startupDatabase.name}' database...`);
        // 2/3 结束 afterPreImport 预留的等待状态，正常进入资源的导入流程,标记 finish 作为结束判断
        await new Promise(async (resolve) => {
            startupDatabase.finish = resolve;
            startupDatabase.afterPreImportResolve();
        });
        console_1.newConsole.trackTimeEnd(`asset-db:worker-startup-database[${startupDatabase.name}]`, { output: true });
        console_1.newConsole.trackMemoryEnd(`asset-db:worker-startup-database[${startupDatabase.name}]`);
        this.assetDBInfo[startupDatabase.name].state = 'startup';
        const db = this.assetDBMap[startupDatabase.name];
        this.emit('db-started', db);
        console_1.newConsole.trackTimeEnd(`asset-db: startup '${startupDatabase.name}' database...`);
    }
    /**
     * 启动某个指定数据库
     * @param name
     */
    async _startDB(name) {
        const db = this.assetDBMap[name];
        console_1.newConsole.trackTimeStart(`asset-db:worker-startup-database[${db.options.name}]`);
        console_1.newConsole.trackMemoryStart(`asset-db:worker-startup-database[${db.options.name}]`);
        this.assetDBInfo[name].state = 'start';
        const preImporterHandler = getPreImporterHandler(this.assetDBInfo[name].preImportExtList);
        if (preImporterHandler) {
            db.preImporterHandler = preImporterHandler;
        }
        const hooks = {
            afterScan,
        };
        hooks.afterPreImport = async () => {
            await afterPreImport(db);
        };
        console.debug(`start asset-db(${name})...`);
        await db.start({
            hooks,
        });
        this.assetDBInfo[name].state = 'startup';
        this.emit('db-started', db);
        console_1.newConsole.trackTimeEnd(`asset-db:worker-startup-database[${db.options.name}]`, { output: true });
        console_1.newConsole.trackMemoryEnd(`asset-db:worker-startup-database[${db.options.name}]`);
        return;
    }
    /**
     * 添加某个 asset db
     */
    async addDB(info) {
        this.assetDBInfo[info.name] = patchAssetDBInfo(info);
        await this.startDB(this.assetDBInfo[info.name]);
    }
    /**
     * 移除某个 asset-db
     * @param name
     * @returns
     */
    async removeDB(name) {
        if (this.isPause) {
            console.log(i18n_1.default.t('assets.asset_d_b_pause_tips', { operate: 'removeDB' }));
            return new Promise((resolve) => {
                this._addTaskToQueue({
                    func: this._removeDB.bind(this),
                    args: [name],
                    resolve,
                });
            });
        }
        return await this._removeDB(name);
    }
    async _operate(name, ...args) {
        const taskId = name + Date.now();
        if (name.endsWith('Asset')) {
            this.assetBusyTask.add(taskId);
        }
        try {
            // @ts-ignore
            const res = await this[name](...args);
            this.assetBusyTask.delete(taskId);
            return res;
        }
        catch (error) {
            console.error(`${name} failed with args: ${args.toString()}`);
            console.error(error);
            this.assetBusyTask.delete(taskId);
        }
    }
    async _removeDB(name) {
        const db = this.assetDBMap[name];
        if (!db) {
            return;
        }
        await db.stop();
        this.emit('db-removed', db);
        delete this.assetDBMap[name];
        delete this.assetDBInfo[name];
        this.emit('assets:db-close', name);
    }
    /**
     * 刷新所有数据库
     * @returns
     */
    async refresh() {
        if (!this.ready) {
            return;
        }
        if (this.state !== 'free' || this.isPause || this.assetBusy) {
            if (this.isPause) {
                console.log(i18n_1.default.t('assets.asset_d_b_pause_tips', { operate: 'refresh' }));
            }
            return new Promise((resolve) => {
                this._addTaskToQueue({
                    func: this._refresh.bind(this),
                    args: [],
                    resolve,
                });
            });
        }
        return await this._refresh();
    }
    async _refresh() {
        this.state = 'busy';
        console_1.newConsole.trackTimeStart('assets:refresh-all-database');
        for (const name in this.assetDBMap) {
            if (!this.assetDBMap[name]) {
                console.debug(`Get assetDB ${name} form manager failed!`);
                continue;
            }
            const db = this.assetDBMap[name];
            await db.refresh(db.options.target, {
                ignoreSelf: true,
                // 只有 assets 资源库做 effect 编译处理
                hooks: name === 'assets' ? {
                    afterPreImport: async () => {
                        await afterPreImport(db);
                    },
                } : {},
            });
            console.debug(`refresh db ${name} success`);
        }
        console_1.newConsole.trackTimeEnd('asset-db:refresh-all-database', { output: true });
        this.emit('assets:refresh-finish');
        this.state = 'free';
        this.step();
    }
    /**
     * 懒刷新资源，请勿使用，目前的逻辑是针对重刷文件夹定制的
     * @param file
     */
    async autoRefreshAssetLazy(pathOrUrlOrUUID) {
        if (!this.waitingRefreshAsset.includes(pathOrUrlOrUUID)) {
            this.waitingRefreshAsset.push(pathOrUrlOrUUID);
        }
        this.autoRefreshTimer && clearTimeout(this.autoRefreshTimer);
        return new Promise((resolve) => {
            this.autoRefreshTimer = setTimeout(async () => {
                const taskId = 'autoRefreshAssetLazy' + Date.now();
                this.assetBusyTask.add(taskId);
                const files = JSON.parse(JSON.stringify(this.waitingRefreshAsset));
                this.waitingRefreshAsset.length = 0;
                await Promise.all(files.map((file) => assetdb.refresh(file)));
                this.assetBusyTask.delete(taskId);
                this.step();
                resolve(true);
            }, 100);
        });
    }
    /**
     * 恢复被暂停的数据库
     * @returns
     */
    async resume() {
        if (!this.hasPause && !this.startPause) {
            return true;
        }
        this.hasPause = false;
        this.startPause = false;
        this.emit('assets:resume');
        await this.step();
        return true;
    }
    async addTask(func, args) {
        if (this.isPause || this.state === 'busy') {
            console.log(i18n_1.default.t('assets.asset_d_b_pause_tips', { operate: func.name }));
            return new Promise((resolve) => {
                this._addTaskToQueue({
                    func,
                    args: args,
                    resolve,
                });
            });
        }
        return await func(...args);
    }
    _addTaskToQueue(task) {
        const last = this.waitingTaskQueue[this.waitingTaskQueue.length - 1];
        const curTask = {
            func: task.func,
            args: task.args,
        };
        if (task.resolve) {
            curTask.resolves = [task.resolve];
        }
        if (!last) {
            this.waitingTaskQueue.push(curTask);
            this.step();
            return;
        }
        // 不一样的任务添加进队列
        if (last.func.name !== curTask.func.name || curTask.args.toString() !== last.args.toString()) {
            this.waitingTaskQueue.push(curTask);
            this.step();
            return;
        }
        // 将一样的任务合并
        if (!task.resolve) {
            return;
        }
        if (last.resolves) {
            last.resolves.push(task.resolve);
        }
        else {
            last.resolves = curTask.resolves;
        }
        this.step();
    }
    async step() {
        // 存在等待的 handle 先处理回调
        if (this.startPause && this.waitPauseHandle) {
            this.waitPauseHandle(true);
            this.waitPauseHandle = undefined;
        }
        // db 暂停时，不处理等待任务
        if (this.isPause || !this.waitingTaskQueue.length || this.state === 'busy') {
            return;
        }
        // 深拷贝以避免在处理的过程中持续收到任务
        let waitingTaskQueue = Array.from(this.waitingTaskQueue);
        const lastWaitingQueue = [];
        // 当同时有资源操作与整体的检查刷新任务时，优先执行资源操作任务
        waitingTaskQueue = waitingTaskQueue.filter((task) => {
            if (!this.assetBusy || (this.assetBusy && task.func.name !== '_refresh')) {
                return true;
            }
            lastWaitingQueue.push(task);
            return false;
        });
        this.waitingTaskQueue = lastWaitingQueue;
        for (let index = 0; index < waitingTaskQueue.length; index++) {
            const task = waitingTaskQueue[index];
            try {
                if (task.func.name === '_refresh' && this.assetBusy) {
                    // 没有执行的任务塞回队列
                    this.waitingTaskQueue.push(task);
                    continue;
                }
                const res = await task.func(...task.args);
                if (!task.resolves) {
                    return;
                }
                task.resolves.forEach((resolve) => resolve(res));
            }
            catch (error) {
                console.warn(error);
            }
        }
        // 当前 step 的处理任务完成即可结束，剩余任务会在下一次 step 中处理
    }
    /**
     * 暂停数据库
     * @param source 来源标识
     * @returns
     */
    async pause(source = 'unkown') {
        this.startPause = true;
        // 只要当前底层没有正在处理的资源都视为资源进入可暂停状态
        if (!this.isBusy()) {
            this.hasPause = true;
            this.emit('assets:pause', source);
            console.log(`Asset DB is paused with ${source}!`);
            return true;
        }
        if (!this.hasPause) {
            return this.waitPausePromiseTask;
        }
        this.waitPausePromiseTask = new Promise((resolve) => {
            this.waitPauseHandle = () => {
                this.waitPausePromiseTask = undefined;
                this.emit('assets:pause', source);
                console.log(`Asset DB is paused with ${source}!`);
                this.hasPause = true;
                resolve(true);
            };
        });
        // 2 分钟的超时时间，超过自动返回回调
        setTimeout(() => {
            this.waitPausePromiseTask && (0, utils_1.decidePromiseState)(this.waitPausePromiseTask).then(state => {
                if (state === utils_1.PROMISE_STATE.PENDING) {
                    this.hasPause = true;
                    this.emit('assets:pause', source);
                    this.waitPauseHandle();
                    console.debug('Pause asset db time out');
                }
            });
        }, 2000 * 60);
        return this.waitPausePromiseTask;
    }
    /**
     * 重置 AssetDBManager 状态，用于项目切换
     */
    reset() {
        this.assetDBMap = {};
        this.globalInternalLibrary = false;
        this.hasPause = false;
        this.startPause = false;
        this.ready = false;
        this.waitPauseHandle = undefined;
        this.waitPausePromiseTask = undefined;
        this.state = 'free';
        this.assetDBInfo = {};
        this.waitingTaskQueue = [];
        this.waitingRefreshAsset = [];
        this.autoRefreshTimer = undefined;
        this.reimportCheck = false;
        this.assetBusyTask = new Set();
        AssetDBManager.useCache = false;
        AssetDBManager.libraryRoot = undefined;
        AssetDBManager.tempRoot = undefined;
        this.removeAllListeners();
        console.log('[AssetDBManager] reset completed');
    }
}
const assetDBManager = new AssetDBManager();
exports.default = assetDBManager;
globalThis.assetDBManager = assetDBManager;
function patchAssetDBInfo(config) {
    return {
        name: config.name,
        target: utils_2.default.Path.normalize(config.target),
        readonly: !!config.readonly,
        temp: config.temp || utils_2.default.Path.normalize((0, path_1.join)(AssetDBManager.tempRoot, 'asset-db', config.name)),
        library: config.library || AssetDBManager.libraryRoot,
        level: 4,
        globList: asset_config_1.default.data.globList,
        ignoreFiles: [],
        visible: config.visible,
        state: 'none',
        preImportExtList: config.preImportExtList || [],
    };
}
// TODO 排队队列做合并
// class AutoMergeQueue extends Array {
//     add(item: IWaitingTask) {
//         const lastTask = this[this.length - 1];
//         // 自动合并和上一个任务一样的
//         if (!lastTask || !lodash.isEqual({name: item.name, args: item.args}, {name: lastTask.name, args: lastTask.args})) {
//             return this.push(item);
//         }
//         if (!item.resolve) {
//             return this.length - 1;
//         }
//         lastTask.resolves = lastTask.resolves ? [] : lastTask.resolves;
//         lastTask.resolve && lastTask.resolves.push(lastTask.resolve);
//         lastTask.resolves.push(item.resolve);
//     }
// }
const layerMask = [];
for (let i = 0; i <= 19; i++) {
    layerMask[i] = 1 << i;
}
const defaultPreImportExtList = ['.ts', '.chunk', '.effect'];
function getPreImporterHandler(preImportExtList) {
    if (!preImportExtList || !preImportExtList.length) {
        preImportExtList = defaultPreImportExtList;
    }
    else {
        preImportExtList = Array.from(new Set(preImportExtList.concat(defaultPreImportExtList)));
    }
    return function (file) {
        // HACK 用于指定部分资源优先导入
        const ext = (0, path_1.extname)(file);
        if (!ext) {
            return true;
        }
        else {
            return preImportExtList.includes(ext);
        }
    };
}
const afterScan = async function (files) {
    let dirIndex = 0;
    let chunkIndex = 0;
    let effectIndex = 0;
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const ext = (0, path_1.extname)(file);
        if (!ext) {
            files.splice(i, 1);
            files.splice(dirIndex, 0, file);
            dirIndex += 1;
        }
        else if (ext === '.chunk') {
            files.splice(i, 1);
            files.splice(dirIndex + chunkIndex, 0, file);
            chunkIndex += 1;
        }
        else if (ext === '.effect') {
            files.splice(i, 1);
            files.splice(dirIndex + chunkIndex + effectIndex, 0, file);
            effectIndex += 1;
        }
    }
};
async function afterPreImport(db) {
    // 先把已收集的任务队列（preImporterHandler 过滤出来的那部分资源类型）内容优先导入执行完毕
    db.taskManager.start();
    await db.taskManager.waitQueue();
    db.taskManager.stop();
}
async function afterStartDB(dbInfoMap) {
    await (0, asset_handler_2.compileEffect)();
    // 启动数据库后，打开 effect 导入后的自动重新生成 effect.bin 开关
    await (0, asset_handler_2.startAutoGenEffectBin)();
    // 脚本系统未触发构建，启动脚本构建流程
    if (!scripting_1.default.isTargetReady('editor')) {
        const options = {
            ccType: 'cc.Script',
        };
        // TODO 底层 assetDB 支持查询过滤后，就可以移除这里的 globalThis.assetQuery
        const assetInfos = globalThis.assetQuery.queryAssetInfos(options, ['meta', 'url', 'file', 'importer', 'type']);
        for (const assetInfo of assetInfos) {
            const assetChange = {
                type: asset_1.AssetActionEnum.add,
                uuid: assetInfo.uuid,
                filePath: assetInfo.file,
                importer: assetInfo.importer,
                userData: assetInfo.meta?.userData || {},
            };
            try {
                // 编译报错会抛异常，不能影响启动流程
                await scripting_1.default.compileScripts([assetChange]);
            }
            catch (error) {
                console.error(error);
            }
        }
    }
    // 目前结构里，没有关闭数据库的逻辑
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXNzZXQtZGIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi9zcmMvY29yZS9hc3NldHMvbWFuYWdlci9hc3NldC1kYi50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiQUFBQSxZQUFZLENBQUM7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBR2IseURBQTJDO0FBQzNDLG9EQUFrQztBQUNsQyx1Q0FBcUQ7QUFDckQsK0JBQStDO0FBQy9DLGdEQUFnRDtBQUNoRCxvQ0FBNkQ7QUFDN0Qsc0RBQXFDO0FBQ3JDLG9FQUFrRDtBQUNsRCwyREFBbUM7QUFDbkMsNkRBQXFDO0FBQ3JDLG1FQUEwQztBQUMxQyxvREFBd0U7QUFDeEUsZ0VBQXdDO0FBQ3hDLHFGQUErRjtBQUMvRixzREFBNkQ7QUFFN0QsTUFBTSxlQUFlLEdBQTJCO0lBQzVDLFFBQVEsRUFBRSxFQUFFO0lBQ1osTUFBTSxFQUFFLEVBQUU7Q0FDYixDQUFDO0FBc0JGOztHQUVHO0FBQ0gsTUFBTSxjQUFlLFNBQVEsZ0JBQVk7SUFDOUIsVUFBVSxHQUFvQyxFQUFFLENBQUM7SUFDakQscUJBQXFCLEdBQUcsS0FBSyxDQUFDO0lBRTdCLFFBQVEsR0FBRyxLQUFLLENBQUM7SUFDakIsVUFBVSxHQUFHLEtBQUssQ0FBQztJQUMzQixJQUFXLE9BQU87UUFDZCwyQ0FBMkM7UUFDM0MsT0FBTyxLQUFLLENBQUM7SUFDakIsQ0FBQztJQUNNLEtBQUssR0FBRyxLQUFLLENBQUM7SUFDYixlQUFlLENBQVk7SUFDM0Isb0JBQW9CLENBQW9CO0lBQ3hDLEtBQUssR0FBaUIsTUFBTSxDQUFDO0lBQzlCLFdBQVcsR0FBaUMsRUFBRSxDQUFDO0lBQzlDLGdCQUFnQixHQUF1QixFQUFFLENBQUM7SUFDMUMsbUJBQW1CLEdBQWEsRUFBRSxDQUFDO0lBQ25DLGdCQUFnQixDQUFrQjtJQUMxQyxJQUFZLFNBQVM7UUFDakIsT0FBTyxJQUFJLENBQUMsYUFBYSxDQUFDLElBQUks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QyxhQUFhLENBQUMsUUFBUSxDQUFDLEVBQUUsQ0FBQztRQUNyQyxNQUFNLE9BQU8sR0FBc0I7WUFDL0IsTUFBTSxFQUFFLFdBQVc7U0FDdEIsQ0FBQztRQUNGLHlEQUF5RDtRQUN6RCxNQUFNLFVBQVUsR0FBRyxVQUFVLENBQUMsVUFBVSxDQUFDLGVBQWUsQ0FBQyxPQUFPLEVBQUUsQ0FBQyxNQUFNLEVBQUUsS0FBSyxFQUFFLE1BQU0sRUFBRSxVQUFVLEVBQUUsTUFBTSxDQUFDLENBQWlCLENBQUM7UUFDL0gsS0FBSyxNQUFNLFNBQVMsSUFBSSxVQUFVLEVBQUUsQ0FBQztZQUNqQyxNQUFNLFdBQVcsR0FBb0I7Z0JBQ2pDLElBQUksRUFBRSx1QkFBZSxDQUFDLEdBQUc7Z0JBQ3pCLElBQUksRUFBRSxTQUFTLENBQUMsSUFBSTtnQkFDcEIsUUFBUSxFQUFFLFNBQVMsQ0FBQyxJQUFJO2dCQUN4QixRQUFRLEVBQUUsU0FBUyxDQUFDLFFBQVE7Z0JBQzVCLFFBQVEsRUFBRSxTQUFTLENBQUMsSUFBSSxFQUFFLFFBQVEsSUFBSSxFQUFFO2FBQzNDLENBQUM7WUFDRixJQUFJLENBQUM7Z0JBQ0Qsb0JBQW9CO2dCQUNwQixNQUFNLG1CQUFTLENBQUMsY0FBYyxDQUFDLENBQUMsV0FBVyxDQUFDLENBQUMsQ0FBQztZQUNsRCxDQUFDO1lBQUMsT0FBTyxLQUFLLEVBQUUsQ0FBQztnQkFDYixPQUFPLENBQUMsS0FBSyxDQUFDLEtBQUssQ0FBQyxDQUFDO1lBQ3pCLENBQUM7UUFDTCxDQUFDO0lBQ0wsQ0FBQztJQUNELG1CQUFtQjtBQUN2QixDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiJ3VzZSBzdHJpY3QnO1xuXG5pbXBvcnQgeyBBc3NldERCUmVnaXN0ZXJJbmZvLCBJQXNzZXQsIElBc3NldERCSW5mbywgSUFzc2V0SW5mbywgUXVlcnlBc3NldHNPcHRpb24gfSBmcm9tICcuLi9AdHlwZXMvcHJpdmF0ZSc7XG5pbXBvcnQgKiBhcyBhc3NldGRiIGZyb20gJ0Bjb2Nvcy9hc3NldC1kYic7XG5pbXBvcnQgRXZlbnRFbWl0dGVyIGZyb20gJ2V2ZW50cyc7XG5pbXBvcnQgeyBlbnN1cmVEaXJTeW5jLCBleGlzdHNTeW5jIH0gZnJvbSAnZnMtZXh0cmEnO1xuaW1wb3J0IHsgZXh0bmFtZSwgam9pbiwgcmVsYXRpdmUgfSBmcm9tICdwYXRoJztcbmltcG9ydCB7IG5ld0NvbnNvbGUgfSBmcm9tICcuLi8uLi9iYXNlL2NvbnNvbGUnO1xuaW1wb3J0IHsgZGVjaWRlUHJvbWlzZVN0YXRlLCBQUk9NSVNFX1NUQVRFIH0gZnJvbSAnLi4vdXRpbHMnO1xuaW1wb3J0IHBsdWdpbk1hbmFnZXIgZnJvbSAnLi9wbHVnaW4nO1xuaW1wb3J0IGFzc2V0SGFuZGxlck1hbmFnZXIgZnJvbSAnLi9hc3NldC1oYW5kbGVyJztcbmltcG9ydCBpMThuIGZyb20gJy4uLy4uL2Jhc2UvaTE4bic7XG5pbXBvcnQgVXRpbHMgZnJvbSAnLi4vLi4vYmFzZS91dGlscyc7XG5pbXBvcnQgYXNzZXRDb25maWcgZnJvbSAnLi4vYXNzZXQtY29uZmlnJztcbmltcG9ydCB7IGNvbXBpbGVFZmZlY3QsIHN0YXJ0QXV0b0dlbkVmZmVjdEJpbiB9IGZyb20gJy4uL2Fzc2V0LWhhbmRsZXInO1xuaW1wb3J0IHNjcmlwdGluZyBmcm9tICcuLi8uLi9zY3JpcHRpbmcnO1xuaW1wb3J0IHsgQXNzZXRDaGFuZ2VJbmZvLCBEQkNoYW5nZVR5cGUgfSBmcm9tICcuLi8uLi9zY3JpcHRpbmcvcGFja2VyLWRyaXZlci9hc3NldC1kYi1pbnRlcm9wJztcbmltcG9ydCB7IEFzc2V0QWN0aW9uRW51bSB9IGZyb20gJ0Bjb2Nvcy9hc3NldC1kYi9saWJzL2Fzc2V0JztcblxuY29uc3QgQXNzZXREQlByaW9yaXR5OiBSZWNvcmQ8c3RyaW5nLCBudW1iZXI+ID0ge1xuICAgIGludGVybmFsOiA5OSxcbiAgICBhc3NldHM6IDk4LFxufTtcblxuaW50ZXJmYWNlIElTdGFydHVwRGF0YWJhc2VIYW5kbGVJbmZvIHtcbiAgICBuYW1lOiBzdHJpbmc7XG4gICAgYWZ0ZXJQcmVJbXBvcnRSZXNvbHZlOiBGdW5jdGlvbjtcbiAgICBmaW5pc2g/OiBGdW5jdGlvbjtcbn1cblxudHlwZSBSZWZyZXNoU3RhdGUgPSAnZnJlZScgfCAnYnVzeScgfCAnd2FpdCc7XG5cbmludGVyZmFjZSBJV2FpdGluZ1Rhc2sge1xuICAgIGZ1bmM6IEZ1bmN0aW9uO1xuICAgIGFyZ3M6IGFueVtdO1xuICAgIHJlc29sdmU/OiBGdW5jdGlvbjtcbn1cblxuaW50ZXJmYWNlIElXYWl0aW5nVGFza0luZm8ge1xuICAgIGZ1bmM6IEZ1bmN0aW9uO1xuICAgIGFyZ3M6IGFueVtdO1xuICAgIHJlc29sdmVzPzogRnVuY3Rpb25bXTtcbn1cblxuLyoqXG4gKiDmgLvnrqHnkIblmajvvIznrqHnkIbmlbTkuKrotYTmupDov5vnqIvnmoTlkK/liqjmtYHnqIvjgIHku6Xlj4rkuIDkupvlrZDnrqHnkIblmajnmoTlkK/liqjmtYHnqItcbiAqL1xuY2xhc3MgQXNzZXREQk1hbmFnZXIgZXh0ZW5kcyBFdmVudEVtaXR0ZXIge1xuICAgIHB1YmxpYyBhc3NldERCTWFwOiBSZWNvcmQ8c3RyaW5nLCBhc3NldGRiLkFzc2V0REI+ID0ge307XG4gICAgcHVibGljIGdsb2JhbEludGVybmFsTGlicmFyeSA9IGZhbHNlO1xuXG4gICAgcHJpdmF0ZSBoYXNQYXVzZSA9IGZhbHNlO1xuICAgIHByaXZhdGUgc3RhcnRQYXVzZSA9IGZhbHNlO1xuICAgIHB1YmxpYyBnZXQgaXNQYXVzZSgpIHtcbiAgICAgICAgLy8gcmV0dXJuIHRoaXMuaGFzUGF1c2UgfHwgdGhpcy5zdGFydFBhdXNlO1xuICAgICAgICByZXR1cm4gZmFsc2U7XG4gICAgfVxuICAgIHB1YmxpYyByZWFkeSA9IGZhbHNlO1xuICAgIHByaXZhdGUgd2FpdFBhdXNlSGFuZGxlPzogRnVuY3Rpb247XG4gICAgcHJpdmF0ZSB3YWl0UGF1c2VQcm9taXNlVGFzaz86IFByb21pc2U8Ym9vbGVhbj47XG4gICAgcHJpdmF0ZSBzdGF0ZTogUmVmcmVzaFN0YXRlID0gJ2ZyZWUnO1xuICAgIHB1YmxpYyBhc3NldERCSW5mbzogUmVjb3JkPHN0cmluZywgSUFzc2V0REJJbmZvPiA9IHt9O1xuICAgIHByaXZhdGUgd2FpdGluZ1Rhc2tRdWV1ZTogSVdhaXRpbmdUYXNrSW5mb1tdID0gW107XG4gICAgcHJpdmF0ZSB3YWl0aW5nUmVmcmVzaEFzc2V0OiBzdHJpbmdbXSA9IFtdO1xuICAgIHByaXZhdGUgYXV0b1JlZnJlc2hUaW1lcj86IE5vZGVKUy5UaW1lb3V0O1xuICAgIHByaXZhdGUgZ2V0IGFzc2V0QnVzeSgpIHtcbiAgICAgICAgcmV0dXJuIHRoaXMuYXNzZXRCdXN5VGFzay5zaXplID4gMDtcbiAgICB9XG4gICAgcHJpdmF0ZSByZWltcG9ydENoZWNrID0gZmFsc2U7XG4gICAgcHJpdmF0ZSBhc3NldEJ1c3lUYXNrID0gbmV3IFNldCgpO1xuICAgIHByaXZhdGUgcGx1Z2luTWFuYWdlciA9IHBsdWdpbk1hbmFnZXI7XG4gICAgcHJpdmF0ZSBhc3NldEhhbmRsZXJNYW5hZ2VyID0gYXNzZXRIYW5kbGVyTWFuYWdlcjtcblxuICAgIHN0YXRpYyB1c2VDYWNoZSA9IGZhbHNlO1xuICAgIHN0YXRpYyBsaWJyYXJ5Um9vdDogc3RyaW5nO1xuICAgIHN0YXRpYyB0ZW1wUm9vdDogc3RyaW5nO1xuXG4gICAgZ2V0IGZyZWUoKSB7XG4gICAgICAgIHJldHVybiB0aGlzLnJlYWR5ICYmICF0aGlzLmlzUGF1c2UgJiYgdGhpcy5zdGF0ZSAhPT0gJ2ZyZWUnICYmICF0aGlzLmFzc2V0QnVzeTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDliJ3lp4vljJbvvIzpnIDopoHkvJjlhYjosIPnlKhcbiAgICAgKiBAcGFyYW0g6LWE5rqQ6YWN572u5L+h5oGvIFxuICAgICAqL1xuICAgIGFzeW5jIGluaXQoKSB7XG4gICAgICAgIGNvbnN0IHsgYXNzZXREQkxpc3QsIGZsYWdSZWltcG9ydENoZWNrLCBsaWJyYXJ5Um9vdCwgdGVtcFJvb3QsIHJlc3RvcmVBc3NldERCRnJvbUNhY2hlIH0gPSBhc3NldENvbmZpZy5kYXRhO1xuICAgICAgICBpZiAoIWFzc2V0REJMaXN0Lmxlbmd0aCkge1xuICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKGkxOG4udCgnYXNzZXRzLmluaXQubm9fYXNzZXRfZGJfbGlzdCcpKTtcbiAgICAgICAgfVxuICAgICAgICBBc3NldERCTWFuYWdlci5saWJyYXJ5Um9vdCA9IGxpYnJhcnlSb290O1xuICAgICAgICBBc3NldERCTWFuYWdlci50ZW1wUm9vdCA9IHRlbXBSb290O1xuICAgICAgICBBc3NldERCTWFuYWdlci51c2VDYWNoZSA9IHJlc3RvcmVBc3NldERCRnJvbUNhY2hlO1xuICAgICAgICBhc3NldERCTGlzdC5mb3JFYWNoKChpbmZvKSA9PiB7XG4gICAgICAgICAgICB0aGlzLmFzc2V0REJJbmZvW2luZm8ubmFtZV0gPSBwYXRjaEFzc2V0REJJbmZvKGluZm8pO1xuICAgICAgICB9KTtcbiAgICAgICAgLy8gVE9ETyDniYjmnKzljYfnuqfotYTmupDlupTor6Xlj6rorqToh6rouqvorrDlvZXnmoTniYjmnKzlj7dcbiAgICAgICAgLy8gaWYgKEFzc2V0REJNYW5hZ2VyLnVzZUNhY2hlICYmIFByb2plY3QuaW5mby52ZXJzaW9uICE9PSBQcm9qZWN0LmluZm8ubGFzdFZlcnNpb24pIHtcbiAgICAgICAgLy8gICAgIEFzc2V0REJNYW5hZ2VyLnVzZUNhY2hlID0gZmFsc2U7XG4gICAgICAgIC8vICAgICBjb25zb2xlLmxvZyhpMThuLnQoJ2Fzc2V0cy5yZXN0b3JlQXNzZXREQkZyb21DYWNoZUluVmFsaWQudXBncmFkZScpKTtcbiAgICAgICAgLy8gfVxuXG4gICAgICAgIGlmIChBc3NldERCTWFuYWdlci51c2VDYWNoZSAmJiAhZXhpc3RzU3luYyhBc3NldERCTWFuYWdlci5saWJyYXJ5Um9vdCkpIHtcbiAgICAgICAgICAgIEFzc2V0REJNYW5hZ2VyLnVzZUNhY2hlID0gZmFsc2U7XG4gICAgICAgICAgICBjb25zb2xlLmxvZyhpMThuLnQoJ2Fzc2V0cy5yZXN0b3JlX2Fzc2V0X2RfYl9mcm9tX2NhY2hlX2luX3ZhbGlkLm5vX2xpYnJhcnlfcGF0aCcpKTtcbiAgICAgICAgfVxuICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbk1hbmFnZXIuaW5pdCgpO1xuICAgICAgICBhd2FpdCB0aGlzLmFzc2V0SGFuZGxlck1hbmFnZXIuaW5pdCgpO1xuXG4gICAgICAgIHRoaXMucmVpbXBvcnRDaGVjayA9IGZsYWdSZWltcG9ydENoZWNrO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOWQr+WKqOaVsOaNruW6k+WFpeWPo1xuICAgICAqL1xuICAgIGFzeW5jIHN0YXJ0KCkge1xuICAgICAgICBuZXdDb25zb2xlLnRyYWNrVGltZVN0YXJ0KCdhc3NldHM6c3RhcnQtZGF0YWJhc2UnKTtcblxuICAgICAgICBpZiAoQXNzZXREQk1hbmFnZXIudXNlQ2FjaGUpIHtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMuX3N0YXJ0RnJvbUNhY2hlKCk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAvLyBhd2FpdCB0aGlzLl9zdGFydCgpO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5fc3RhcnREaXJlY3RseSgpO1xuICAgICAgICB9XG4gICAgICAgIGF3YWl0IGFmdGVyU3RhcnREQih0aGlzLmFzc2V0REJJbmZvKTtcbiAgICAgICAgdGhpcy5yZWFkeSA9IHRydWU7XG4gICAgICAgIG5ld0NvbnNvbGUudHJhY2tUaW1lRW5kKCdhc3NldC1kYjpzdGFydC1kYXRhYmFzZScsIHsgb3V0cHV0OiB0cnVlIH0pO1xuICAgICAgICAvLyDmgKfog73mtYvor5U6IOi1hOa6kOWGt+WvvOWFpVxuICAgICAgICBuZXdDb25zb2xlLnRyYWNrVGltZUVuZCgnYXNzZXQtZGI6cmVhZHknLCB7IG91dHB1dDogdHJ1ZSB9KTtcbiAgICAgICAgdGhpcy5lbWl0KCdhc3NldHM6cmVhZHknKTtcbiAgICAgICAgLy8gVE9ETyDkuI3mmK/luLjpqbvmqKHlvI/vvIzliJnml6DpnIDlvIDlkK/vvIzlkK/liqjmiJDlip/lkI7vvIzlvIDlp4vliqDovb3lsJrmnKrms6jlhoznmoTotYTmupDlpITnkIblmahcbiAgICAgICAgLy8gdGhpcy5hc3NldEhhbmRsZXJNYW5hZ2VyLmFjdGl2YXRlUmVnaXN0ZXJBbGwoKTtcblxuICAgICAgICB0aGlzLnN0ZXAoKTtcbiAgICAgICAgLy8gVE9ETyDlkK/liqjmiJDlip/lkI7lvIDlp4vlho3ljrvlgZrkuIDkupvml6Xlv5fnvJPlrZjmuIXnkIZcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDpppbmrKHlkK/liqjmlbDmja7lupNcbiAgICAgKi9cbiAgICBwcml2YXRlIGFzeW5jIF9zdGFydCgpIHtcbiAgICAgICAgbmV3Q29uc29sZS50cmFja01lbW9yeVN0YXJ0KCdhc3NldHM6d29ya2VyLWluaXQ6IHByZVN0YXJ0Jyk7XG4gICAgICAgIGNvbnN0IGFzc2V0REJOYW1lcyA9IE9iamVjdC5rZXlzKHRoaXMuYXNzZXREQkluZm8pLnNvcnQoKGEsIGIpID0+IChBc3NldERCUHJpb3JpdHlbYl0gfHwgMCkgLSAoQXNzZXREQlByaW9yaXR5W2FdIHx8IDApKTtcbiAgICAgICAgY29uc3Qgc3RhcnR1cERhdGFiYXNlUXVldWU6IElTdGFydHVwRGF0YWJhc2VIYW5kbGVJbmZvW10gPSBbXTtcbiAgICAgICAgZm9yIChjb25zdCBhc3NldERCTmFtZSBvZiBhc3NldERCTmFtZXMpIHtcbiAgICAgICAgICAgIGNvbnN0IGRiID0gYXdhaXQgdGhpcy5fY3JlYXRlREIodGhpcy5hc3NldERCSW5mb1thc3NldERCTmFtZV0pO1xuICAgICAgICAgICAgY29uc3Qgd2FpdGluZ1N0YXJ0dXBEQkluZm8gPSBhd2FpdCB0aGlzLl9wcmVTdGFydERCKGRiKTtcbiAgICAgICAgICAgIHN0YXJ0dXBEYXRhYmFzZVF1ZXVlLnB1c2god2FpdGluZ1N0YXJ0dXBEQkluZm8pO1xuICAgICAgICB9XG4gICAgICAgIG5ld0NvbnNvbGUudHJhY2tNZW1vcnlFbmQoJ2Fzc2V0LWRiOndvcmtlci1pbml0OiBwcmVTdGFydCcpO1xuXG4gICAgICAgIG5ld0NvbnNvbGUudHJhY2tNZW1vcnlTdGFydCgnYXNzZXRzOndvcmtlci1pbml0OiBzdGFydHVwJyk7XG4gICAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgc3RhcnR1cERhdGFiYXNlUXVldWUubGVuZ3RoOyBpKyspIHtcbiAgICAgICAgICAgIGNvbnN0IHN0YXJ0dXBEYXRhYmFzZSA9IHN0YXJ0dXBEYXRhYmFzZVF1ZXVlW2ldO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5fc3RhcnR1cERCKHN0YXJ0dXBEYXRhYmFzZSk7XG4gICAgICAgIH1cbiAgICAgICAgbmV3Q29uc29sZS50cmFja01lbW9yeUVuZCgnYXNzZXQtZGI6d29ya2VyLWluaXQ6IHN0YXJ0dXAnKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDnm7TmjqXlkK/liqjmlbDmja7lupNcbiAgICAgKi9cbiAgICBwcml2YXRlIGFzeW5jIF9zdGFydERpcmVjdGx5KCkge1xuICAgICAgICBjb25zdCBhc3NldERCTmFtZXMgPSBPYmplY3Qua2V5cyh0aGlzLmFzc2V0REJJbmZvKS5zb3J0KChhLCBiKSA9PiAoQXNzZXREQlByaW9yaXR5W2JdIHx8IDApIC0gKEFzc2V0REJQcmlvcml0eVthXSB8fCAwKSk7XG4gICAgICAgIGZvciAoY29uc3QgYXNzZXREQk5hbWUgb2YgYXNzZXREQk5hbWVzKSB7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLnN0YXJ0REIodGhpcy5hc3NldERCSW5mb1thc3NldERCTmFtZV0pO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5LuO57yT5a2Y5ZCv5Yqo5pWw5o2u5bqT77yM5aaC5p6c5oGi5aSN5aSx6LSl5Lya5Zue6YCA5Yiw5Y6f5aeL55qE5ZCv5Yqo5rWB56iLXG4gICAgICovXG4gICAgcHJpdmF0ZSBhc3luYyBfc3RhcnRGcm9tQ2FjaGUoKSB7XG4gICAgICAgIGNvbnNvbGUuZGVidWcoJ3RyeSBzdGFydCBhbGwgYXNzZXREQiBmcm9tIGNhY2hlLi4uJyk7XG4gICAgICAgIGNvbnN0IGFzc2V0REJOYW1lcyA9IE9iamVjdC5rZXlzKHRoaXMuYXNzZXREQkluZm8pLnNvcnQoKGEsIGIpID0+IChBc3NldERCUHJpb3JpdHlbYl0gfHwgMCkgLSAoQXNzZXREQlByaW9yaXR5W2FdIHx8IDApKTtcbiAgICAgICAgZm9yIChjb25zdCBhc3NldERCTmFtZSBvZiBhc3NldERCTmFtZXMpIHtcbiAgICAgICAgICAgIGNvbnN0IGRiID0gYXdhaXQgdGhpcy5fY3JlYXRlREIodGhpcy5hc3NldERCSW5mb1thc3NldERCTmFtZV0pO1xuICAgICAgICAgICAgaWYgKGV4aXN0c1N5bmMoZGIuY2FjaGVQYXRoKSkge1xuICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICAgIGF3YWl0IGRiLnN0YXJ0V2l0aENhY2hlKCk7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMuYXNzZXREQkluZm9bYXNzZXREQk5hbWVdLnN0YXRlID0gJ3N0YXJ0dXAnO1xuICAgICAgICAgICAgICAgICAgICB0aGlzLmVtaXQoJ2RiLXN0YXJ0ZWQnLCBkYik7XG4gICAgICAgICAgICAgICAgICAgIGNvbnNvbGUuZGVidWcoYHN0YXJ0IGRiICR7YXNzZXREQk5hbWV9IHdpdGggY2FjaGUgc3VjY2Vzc2ApO1xuICAgICAgICAgICAgICAgICAgICB0aGlzLmVtaXQoJ2Fzc2V0czpkYi1yZWFkeScsIGFzc2V0REJOYW1lKTtcbiAgICAgICAgICAgICAgICAgICAgY29udGludWU7XG4gICAgICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcihlcnJvcik7XG4gICAgICAgICAgICAgICAgICAgIGNvbnNvbGUud2Fybihgc3RhcnQgZGIgJHthc3NldERCTmFtZX0gd2l0aCBjYWNoZSBmYWlsZWQsIHRyeSB0byBzdGFydCBkYiAke2Fzc2V0REJOYW1lfSB3aXRob3V0IGNhY2hlYCk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAvLyDmsqHmnInmraPluLjotbDlroznvJPlrZjmgaLlpI3vvIzotbDmma7pgJrnmoTlkK/liqjmtYHnqItcbiAgICAgICAgICAgIGNvbnN0IHdhaXRpbmdTdGFydHVwREJJbmZvID0gYXdhaXQgdGhpcy5fcHJlU3RhcnREQihkYik7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLl9zdGFydHVwREIod2FpdGluZ1N0YXJ0dXBEQkluZm8pO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHVibGljIGlzQnVzeSgpIHtcbiAgICAgICAgZm9yIChjb25zdCBuYW1lIGluIHRoaXMuYXNzZXREQk1hcCkge1xuICAgICAgICAgICAgaWYgKCF0aGlzLmFzc2V0REJNYXBbbmFtZV0pIHtcbiAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGNvbnN0IGRiID0gdGhpcy5hc3NldERCTWFwW25hbWVdO1xuICAgICAgICAgICAgaWYgKGRiLmFzc2V0UHJvZ3Jlc3NJbmZvLndhaXQgPiAwKSB7XG4gICAgICAgICAgICAgICAgcmV0dXJuIHRydWU7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIGZhbHNlO1xuICAgIH1cblxuICAgIHB1YmxpYyBoYXNEQihuYW1lOiBzdHJpbmcpIHtcbiAgICAgICAgcmV0dXJuICEhdGhpcy5hc3NldERCTWFwW25hbWVdO1xuICAgIH1cblxuICAgIHByaXZhdGUgYXN5bmMgc3RhcnREQihpbmZvOiBJQXNzZXREQkluZm8pIHtcbiAgICAgICAgaWYgKHRoaXMuaGFzREIoaW5mby5uYW1lKSkge1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG4gICAgICAgIGF3YWl0IHRoaXMuX2NyZWF0ZURCKGluZm8pO1xuICAgICAgICBhd2FpdCB0aGlzLl9zdGFydERCKGluZm8ubmFtZSk7XG4gICAgICAgIHRoaXMuZW1pdCgnYXNzZXRzOmRiLXJlYWR5JywgaW5mby5uYW1lKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDlsIbkuIDkuKrnu53lr7not6/lvoTvvIzovazmiJAgdXJsIOWcsOWdgFxuICAgICAqIEBwYXJhbSBwYXRoXG4gICAgICogQHBhcmFtIGRiTmFtZSDlj6/pgIlcbiAgICAgKi9cbiAgICBwdWJsaWMgcGF0aDJ1cmwocGF0aDogc3RyaW5nLCBkYk5hbWU/OiBzdHJpbmcpOiBzdHJpbmcge1xuICAgICAgICAvLyDlkKbliJnkvJrlh7rnjrDov5Tlm54gJ2RiOi8vaW50ZXJuYWwvLi4vLi4vLi4vLi4vLi4vZGI6L2ludGVybmFsJyDnmoTmg4XlhrVcbiAgICAgICAgaWYgKHBhdGggPT09IGBkYjovLyR7ZGJOYW1lfWApIHtcbiAgICAgICAgICAgIHJldHVybiBwYXRoO1xuICAgICAgICB9XG4gICAgICAgIGxldCBkYXRhYmFzZTtcbiAgICAgICAgaWYgKCFkYk5hbWUpIHtcbiAgICAgICAgICAgIGRhdGFiYXNlID0gT2JqZWN0LnZhbHVlcyhhc3NldERCTWFuYWdlci5hc3NldERCTWFwKS5maW5kKChkYikgPT4gVXRpbHMuUGF0aC5jb250YWlucyhkYi5vcHRpb25zLnRhcmdldCwgcGF0aCkpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgZGF0YWJhc2UgPSBhc3NldERCTWFuYWdlci5hc3NldERCTWFwW2RiTmFtZV07XG4gICAgICAgIH1cbiAgICAgICAgaWYgKCFkYXRhYmFzZSkge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcihgQ2FuIG5vdCBmaW5kIGFzc2V0IGRiIHdpdGggYXNzZXQgcGF0aDogJHtwYXRofWApO1xuICAgICAgICAgICAgcmV0dXJuIHBhdGg7XG4gICAgICAgIH1cblxuICAgICAgICAvLyDlsIYgd2luZG93cyDkuIrnmoQgXFwg6L2s5oiQIC/vvIznu5/kuIDmiJAgdXJsIOagvOW8j1xuICAgICAgICBsZXQgX3BhdGggPSByZWxhdGl2ZShkYXRhYmFzZS5vcHRpb25zLnRhcmdldCwgcGF0aCk7XG4gICAgICAgIF9wYXRoID0gX3BhdGgucmVwbGFjZSgvXFxcXC9nLCAnLycpO1xuXG4gICAgICAgIHJldHVybiBgZGI6Ly8ke2RhdGFiYXNlLm9wdGlvbnMubmFtZX0vJHtfcGF0aH1gO1xuICAgIH1cblxuICAgIHByaXZhdGUgYXN5bmMgX2NyZWF0ZURCKGluZm86IElBc3NldERCSW5mbykge1xuICAgICAgICBlbnN1cmVEaXJTeW5jKGluZm8ubGlicmFyeSk7XG4gICAgICAgIGVuc3VyZURpclN5bmMoaW5mby50ZW1wKTtcbiAgICAgICAgLy8gVE9ETyDnm67moIfmlbDmja7lupPlnLDlnYDkuLrnqbrnmoTml7blgJnvvIzlhbblrp7ml6DpnIDotbDlkI7nu63lrozmlbTnmoTlkK/liqjmtYHnqIvvvIzlj6/ku6XogIPomZHkvJjljJZcbiAgICAgICAgZW5zdXJlRGlyU3luYyhpbmZvLnRhcmdldCk7XG4gICAgICAgIGluZm8uZmxhZ3MgPSB7XG4gICAgICAgICAgICByZWltcG9ydENoZWNrOiB0aGlzLnJlaW1wb3J0Q2hlY2ssXG4gICAgICAgIH07XG4gICAgICAgIGNvbnN0IGRiID0gYXNzZXRkYi5jcmVhdGUoaW5mbyk7XG4gICAgICAgIHRoaXMuYXNzZXREQk1hcFtpbmZvLm5hbWVdID0gZGI7XG4gICAgICAgIGRiLmltcG9ydGVyTWFuYWdlci5maW5kID0gYXN5bmMgKGFzc2V0OiBJQXNzZXQpID0+IHtcbiAgICAgICAgICAgIGNvbnN0IGltcG9ydGVyID0gYXdhaXQgdGhpcy5hc3NldEhhbmRsZXJNYW5hZ2VyLmZpbmRJbXBvcnRlcihhc3NldCwgdHJ1ZSk7XG4gICAgICAgICAgICBpZiAoaW1wb3J0ZXIpIHtcbiAgICAgICAgICAgICAgICByZXR1cm4gaW1wb3J0ZXI7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBjb25zdCBuZXdJbXBvcnRlciA9IGF3YWl0IHRoaXMuYXNzZXRIYW5kbGVyTWFuYWdlci5nZXREZWZhdWx0SW1wb3J0ZXIoYXNzZXQpO1xuICAgICAgICAgICAgcmV0dXJuIG5ld0ltcG9ydGVyIHx8IGltcG9ydGVyO1xuICAgICAgICB9O1xuICAgICAgICB0aGlzLmVtaXQoJ2RiLWNyZWF0ZWQnLCBkYik7XG4gICAgICAgIGNvbnNvbGUuZGVidWcoYGNyZWF0ZSBkYiAke2luZm8ubmFtZX0gc3VjY2VzcyBpbiAke2luZm8ubGlicmFyeX1gKTtcblxuICAgICAgICAgLy8g5Yid5aeL5YyW5LiA5Lqb6ISa5pys6ZyA6KaB55qE5pWw5o2u5bqT5L+h5oGvXG4gICAgICAgICBzY3JpcHRpbmcudXBkYXRlRGF0YWJhc2VzKHtkYklEOiBpbmZvLm5hbWUsIHRhcmdldDogaW5mby50YXJnZXR9LCBEQkNoYW5nZVR5cGUuYWRkKTtcbiAgICAgICAgcmV0dXJuIGRiO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOmihOWQr+WKqCBkYiwg6ZyA6KaB5LiOIF9zdGFydHVwREIg5pCt6YWN5L2/55So77yM6K+35Yu/5Y2V54us6LCD55SoXG4gICAgICogQHBhcmFtIGRiIFxuICAgICAqIEByZXR1cm5zIFxuICAgICAqL1xuICAgIHByaXZhdGUgYXN5bmMgX3ByZVN0YXJ0REIoZGI6IGFzc2V0ZGIuQXNzZXREQikge1xuICAgICAgICBjb25zdCBob29rczogUmVjb3JkPHN0cmluZywgRnVuY3Rpb24+ID0ge1xuICAgICAgICAgICAgYWZ0ZXJTY2FuLFxuICAgICAgICB9O1xuICAgICAgICAvLyBIQUNLIOebruWJjeWboOS4uuS4gOS6m+eJueauiueahOWvvOWFpemcgOaxgu+8jOWwhiBkYiDlkK/liqjmtYHnqIvlvLrliLbliIbmiJDkuobkuKTmrKFcbiAgICAgICAgcmV0dXJuIGF3YWl0IG5ldyBQcm9taXNlPElTdGFydHVwRGF0YWJhc2VIYW5kbGVJbmZvPihhc3luYyAocmVzb2x2ZSwgcmVqZWN0KSA9PiB7XG4gICAgICAgICAgICBjb25zdCBoYW5kbGVJbmZvOiBJU3RhcnR1cERhdGFiYXNlSGFuZGxlSW5mbyA9IHtcbiAgICAgICAgICAgICAgICBuYW1lOiBkYi5vcHRpb25zLm5hbWUsXG4gICAgICAgICAgICAgICAgYWZ0ZXJQcmVJbXBvcnRSZXNvbHZlOiAoKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoYFN0YXJ0IGRhdGFiYXNlICR7ZGIub3B0aW9ucy5uYW1lfSBmYWlsZWQhYCk7XG4gICAgICAgICAgICAgICAgICAgIC8vIOmYsuatouaEj+WkluaDheWGteS4i++8jOi1hOa6kOi/m+eoi+WNoeatu+aXoOS7u+S9leS/oeaBr1xuICAgICAgICAgICAgICAgICAgICBoYW5kbGVJbmZvLmZpbmlzaCAmJiBoYW5kbGVJbmZvLmZpbmlzaCgpO1xuICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICB9O1xuICAgICAgICAgICAgLy8gSEFDSyAxLzMg5ZCv5Yqo5pWw5o2u5bqT5pe277yM5LiN5a+85YWl5YWo6YOo6LWE5rqQ77yM5YWI5oqK6aKE5a+85YWl6LWE5rqQ5a+85YWl5a6M5oiQ5ZCO6L+b5YWl562J5b6F54q25oCBXG4gICAgICAgICAgICBob29rcy5hZnRlclByZUltcG9ydCA9IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICBhd2FpdCBhZnRlclByZUltcG9ydChkYik7XG4gICAgICAgICAgICAgICAgY29uc29sZS5kZWJ1ZyhgUHJlSW1wb3J0IGRiICR7ZGIub3B0aW9ucy5uYW1lfSBzdWNjZXNzYCk7XG4gICAgICAgICAgICAgICAgcmVzb2x2ZShoYW5kbGVJbmZvKTtcbiAgICAgICAgICAgICAgICByZXR1cm4gbmV3IFByb21pc2UoKHJlc29sdmUpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgaGFuZGxlSW5mby5hZnRlclByZUltcG9ydFJlc29sdmUgPSByZXNvbHZlO1xuICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgfTtcbiAgICAgICAgICAgIGhvb2tzLmFmdGVyU3RhcnQgPSAoKSA9PiB7XG4gICAgICAgICAgICAgICAgaGFuZGxlSW5mby5maW5pc2ggJiYgaGFuZGxlSW5mby5maW5pc2goKTtcbiAgICAgICAgICAgIH07XG4gICAgICAgICAgICBkYi5zdGFydCh7XG4gICAgICAgICAgICAgICAgaG9va3MsXG4gICAgICAgICAgICB9KS5jYXRjaCgoZXJyb3IpID0+IHtcbiAgICAgICAgICAgICAgICByZWplY3QoZXJyb3IpO1xuICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB0aGlzLmFzc2V0REJJbmZvW2RiLm9wdGlvbnMubmFtZV0uc3RhdGUgPSAnc3RhcnQnO1xuICAgICAgICB9KTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDlrozlhajlkK/liqjkuYvliY3pooTlkK/liqjnmoQgZGIg77yM6K+35Yu/5Y2V54us6LCD55SoXG4gICAgICogQHBhcmFtIHN0YXJ0dXBEYXRhYmFzZSBcbiAgICAgKi9cbiAgICBwcml2YXRlIGFzeW5jIF9zdGFydHVwREIoc3RhcnR1cERhdGFiYXNlOiBJU3RhcnR1cERhdGFiYXNlSGFuZGxlSW5mbykge1xuICAgICAgICBjb25zb2xlLmRlYnVnKGBTdGFydCB1cCB0aGUgJyR7c3RhcnR1cERhdGFiYXNlLm5hbWV9JyBkYXRhYmFzZS4uLmApO1xuICAgICAgICBuZXdDb25zb2xlLnRyYWNrVGltZVN0YXJ0KGBhc3NldC1kYjogc3RhcnR1cCAnJHtzdGFydHVwRGF0YWJhc2UubmFtZX0nIGRhdGFiYXNlLi4uYCk7XG4gICAgICAgIC8vIDIvMyDnu5PmnZ8gYWZ0ZXJQcmVJbXBvcnQg6aKE55WZ55qE562J5b6F54q25oCB77yM5q2j5bi46L+b5YWl6LWE5rqQ55qE5a+85YWl5rWB56iLLOagh+iusCBmaW5pc2gg5L2c5Li657uT5p2f5Yik5patXG4gICAgICAgIGF3YWl0IG5ldyBQcm9taXNlKGFzeW5jIChyZXNvbHZlKSA9PiB7XG4gICAgICAgICAgICBzdGFydHVwRGF0YWJhc2UuZmluaXNoID0gcmVzb2x2ZTtcbiAgICAgICAgICAgIHN0YXJ0dXBEYXRhYmFzZS5hZnRlclByZUltcG9ydFJlc29sdmUoKTtcbiAgICAgICAgfSk7XG4gICAgICAgIG5ld0NvbnNvbGUudHJhY2tUaW1lRW5kKGBhc3NldC1kYjp3b3JrZXItc3RhcnR1cC1kYXRhYmFzZVske3N0YXJ0dXBEYXRhYmFzZS5uYW1lfV1gLCB7IG91dHB1dDogdHJ1ZSB9KTtcbiAgICAgICAgbmV3Q29uc29sZS50cmFja01lbW9yeUVuZChgYXNzZXQtZGI6d29ya2VyLXN0YXJ0dXAtZGF0YWJhc2VbJHtzdGFydHVwRGF0YWJhc2UubmFtZX1dYCk7XG5cbiAgICAgICAgdGhpcy5hc3NldERCSW5mb1tzdGFydHVwRGF0YWJhc2UubmFtZV0uc3RhdGUgPSAnc3RhcnR1cCc7XG4gICAgICAgIGNvbnN0IGRiID0gdGhpcy5hc3NldERCTWFwW3N0YXJ0dXBEYXRhYmFzZS5uYW1lXTtcbiAgICAgICAgdGhpcy5lbWl0KCdkYi1zdGFydGVkJywgZGIpO1xuICAgICAgICBuZXdDb25zb2xlLnRyYWNrVGltZUVuZChgYXNzZXQtZGI6IHN0YXJ0dXAgJyR7c3RhcnR1cERhdGFiYXNlLm5hbWV9JyBkYXRhYmFzZS4uLmApO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOWQr+WKqOafkOS4quaMh+WumuaVsOaNruW6k1xuICAgICAqIEBwYXJhbSBuYW1lIFxuICAgICAqL1xuICAgIHB1YmxpYyBhc3luYyBfc3RhcnREQihuYW1lOiBzdHJpbmcpIHtcbiAgICAgICAgY29uc3QgZGIgPSB0aGlzLmFzc2V0REJNYXBbbmFtZV07XG4gICAgICAgIG5ld0NvbnNvbGUudHJhY2tUaW1lU3RhcnQoYGFzc2V0LWRiOndvcmtlci1zdGFydHVwLWRhdGFiYXNlWyR7ZGIub3B0aW9ucy5uYW1lfV1gKTtcbiAgICAgICAgbmV3Q29uc29sZS50cmFja01lbW9yeVN0YXJ0KGBhc3NldC1kYjp3b3JrZXItc3RhcnR1cC1kYXRhYmFzZVske2RiLm9wdGlvbnMubmFtZX1dYCk7XG4gICAgICAgIHRoaXMuYXNzZXREQkluZm9bbmFtZV0uc3RhdGUgPSAnc3RhcnQnO1xuXG4gICAgICAgIGNvbnN0IHByZUltcG9ydGVySGFuZGxlciA9IGdldFByZUltcG9ydGVySGFuZGxlcih0aGlzLmFzc2V0REJJbmZvW25hbWVdLnByZUltcG9ydEV4dExpc3QpO1xuICAgICAgICBpZiAocHJlSW1wb3J0ZXJIYW5kbGVyKSB7XG4gICAgICAgICAgICBkYi5wcmVJbXBvcnRlckhhbmRsZXIgPSBwcmVJbXBvcnRlckhhbmRsZXI7XG4gICAgICAgIH1cbiAgICAgICAgY29uc3QgaG9va3M6IFJlY29yZDxzdHJpbmcsIEZ1bmN0aW9uPiA9IHtcbiAgICAgICAgICAgIGFmdGVyU2NhbixcbiAgICAgICAgfTtcblxuICAgICAgICBob29rcy5hZnRlclByZUltcG9ydCA9IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgIGF3YWl0IGFmdGVyUHJlSW1wb3J0KGRiKTtcbiAgICAgICAgfTtcbiAgICAgICAgY29uc29sZS5kZWJ1Zyhgc3RhcnQgYXNzZXQtZGIoJHtuYW1lfSkuLi5gKTtcbiAgICAgICAgYXdhaXQgZGIuc3RhcnQoe1xuICAgICAgICAgICAgaG9va3MsXG4gICAgICAgIH0pO1xuICAgICAgICB0aGlzLmFzc2V0REJJbmZvW25hbWVdLnN0YXRlID0gJ3N0YXJ0dXAnO1xuICAgICAgICB0aGlzLmVtaXQoJ2RiLXN0YXJ0ZWQnLCBkYik7XG4gICAgICAgIG5ld0NvbnNvbGUudHJhY2tUaW1lRW5kKGBhc3NldC1kYjp3b3JrZXItc3RhcnR1cC1kYXRhYmFzZVske2RiLm9wdGlvbnMubmFtZX1dYCwgeyBvdXRwdXQ6IHRydWUgfSk7XG4gICAgICAgIG5ld0NvbnNvbGUudHJhY2tNZW1vcnlFbmQoYGFzc2V0LWRiOndvcmtlci1zdGFydHVwLWRhdGFiYXNlWyR7ZGIub3B0aW9ucy5uYW1lfV1gKTtcbiAgICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOa3u+WKoOafkOS4qiBhc3NldCBkYlxuICAgICAqL1xuICAgIGFzeW5jIGFkZERCKGluZm86IEFzc2V0REJSZWdpc3RlckluZm8pIHtcbiAgICAgICAgdGhpcy5hc3NldERCSW5mb1tpbmZvLm5hbWVdID0gcGF0Y2hBc3NldERCSW5mbyhpbmZvKTtcbiAgICAgICAgYXdhaXQgdGhpcy5zdGFydERCKHRoaXMuYXNzZXREQkluZm9baW5mby5uYW1lXSk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog56e76Zmk5p+Q5LiqIGFzc2V0LWRiXG4gICAgICogQHBhcmFtIG5hbWUgXG4gICAgICogQHJldHVybnMgXG4gICAgICovXG4gICAgYXN5bmMgcmVtb3ZlREIobmFtZTogc3RyaW5nKSB7XG4gICAgICAgIGlmICh0aGlzLmlzUGF1c2UpIHtcbiAgICAgICAgICAgIGNvbnNvbGUubG9nKGkxOG4udCgnYXNzZXRzLmFzc2V0X2RfYl9wYXVzZV90aXBzJyxcbiAgICAgICAgICAgICAgICB7IG9wZXJhdGU6ICdyZW1vdmVEQicgfVxuICAgICAgICAgICAgKSk7XG4gICAgICAgICAgICByZXR1cm4gbmV3IFByb21pc2UoKHJlc29sdmUpID0+IHtcbiAgICAgICAgICAgICAgICB0aGlzLl9hZGRUYXNrVG9RdWV1ZSh7XG4gICAgICAgICAgICAgICAgICAgIGZ1bmM6IHRoaXMuX3JlbW92ZURCLmJpbmQodGhpcyksXG4gICAgICAgICAgICAgICAgICAgIGFyZ3M6IFtuYW1lXSxcbiAgICAgICAgICAgICAgICAgICAgcmVzb2x2ZSxcbiAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIH0pO1xuICAgICAgICB9XG4gICAgICAgIHJldHVybiBhd2FpdCB0aGlzLl9yZW1vdmVEQihuYW1lKTtcbiAgICB9XG5cbiAgICBwcml2YXRlIGFzeW5jIF9vcGVyYXRlKG5hbWU6IHN0cmluZywgLi4uYXJnczogYW55W10pIHtcbiAgICAgICAgY29uc3QgdGFza0lkID0gbmFtZSArIERhdGUubm93KCk7XG4gICAgICAgIGlmIChuYW1lLmVuZHNXaXRoKCdBc3NldCcpKSB7XG4gICAgICAgICAgICB0aGlzLmFzc2V0QnVzeVRhc2suYWRkKHRhc2tJZCk7XG4gICAgICAgIH1cbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIC8vIEB0cy1pZ25vcmVcbiAgICAgICAgICAgIGNvbnN0IHJlcyA9IGF3YWl0IHRoaXNbbmFtZV0oLi4uYXJncyk7XG4gICAgICAgICAgICB0aGlzLmFzc2V0QnVzeVRhc2suZGVsZXRlKHRhc2tJZCk7XG4gICAgICAgICAgICByZXR1cm4gcmVzO1xuICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcihgJHtuYW1lfSBmYWlsZWQgd2l0aCBhcmdzOiAke2FyZ3MudG9TdHJpbmcoKX1gKTtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoZXJyb3IpO1xuICAgICAgICAgICAgdGhpcy5hc3NldEJ1c3lUYXNrLmRlbGV0ZSh0YXNrSWQpO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBhc3luYyBfcmVtb3ZlREIobmFtZTogc3RyaW5nKSB7XG4gICAgICAgIGNvbnN0IGRiID0gdGhpcy5hc3NldERCTWFwW25hbWVdO1xuICAgICAgICBpZiAoIWRiKSB7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cbiAgICAgICAgYXdhaXQgZGIuc3RvcCgpO1xuICAgICAgICB0aGlzLmVtaXQoJ2RiLXJlbW92ZWQnLCBkYik7XG4gICAgICAgIGRlbGV0ZSB0aGlzLmFzc2V0REJNYXBbbmFtZV07XG4gICAgICAgIGRlbGV0ZSB0aGlzLmFzc2V0REJJbmZvW25hbWVdO1xuICAgICAgICB0aGlzLmVtaXQoJ2Fzc2V0czpkYi1jbG9zZScsIG5hbWUpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOWIt+aWsOaJgOacieaVsOaNruW6k1xuICAgICAqIEByZXR1cm5zIFxuICAgICAqL1xuICAgIGFzeW5jIHJlZnJlc2goKSB7XG4gICAgICAgIGlmICghdGhpcy5yZWFkeSkge1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG4gICAgICAgIGlmICh0aGlzLnN0YXRlICE9PSAnZnJlZScgfHwgdGhpcy5pc1BhdXNlIHx8IHRoaXMuYXNzZXRCdXN5KSB7XG4gICAgICAgICAgICBpZiAodGhpcy5pc1BhdXNlKSB7XG4gICAgICAgICAgICAgICAgY29uc29sZS5sb2coaTE4bi50KCdhc3NldHMuYXNzZXRfZF9iX3BhdXNlX3RpcHMnLFxuICAgICAgICAgICAgICAgICAgICB7IG9wZXJhdGU6ICdyZWZyZXNoJyB9XG4gICAgICAgICAgICAgICAgKSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByZXR1cm4gbmV3IFByb21pc2UoKHJlc29sdmUpID0+IHtcbiAgICAgICAgICAgICAgICB0aGlzLl9hZGRUYXNrVG9RdWV1ZSh7XG4gICAgICAgICAgICAgICAgICAgIGZ1bmM6IHRoaXMuX3JlZnJlc2guYmluZCh0aGlzKSxcbiAgICAgICAgICAgICAgICAgICAgYXJnczogW10sXG4gICAgICAgICAgICAgICAgICAgIHJlc29sdmUsXG4gICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gYXdhaXQgdGhpcy5fcmVmcmVzaCgpO1xuICAgIH1cblxuICAgIHByaXZhdGUgYXN5bmMgX3JlZnJlc2goKSB7XG4gICAgICAgIHRoaXMuc3RhdGUgPSAnYnVzeSc7XG4gICAgICAgIG5ld0NvbnNvbGUudHJhY2tUaW1lU3RhcnQoJ2Fzc2V0czpyZWZyZXNoLWFsbC1kYXRhYmFzZScpO1xuICAgICAgICBmb3IgKGNvbnN0IG5hbWUgaW4gdGhpcy5hc3NldERCTWFwKSB7XG4gICAgICAgICAgICBpZiAoIXRoaXMuYXNzZXREQk1hcFtuYW1lXSkge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUuZGVidWcoYEdldCBhc3NldERCICR7bmFtZX0gZm9ybSBtYW5hZ2VyIGZhaWxlZCFgKTtcbiAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGNvbnN0IGRiID0gdGhpcy5hc3NldERCTWFwW25hbWVdO1xuICAgICAgICAgICAgYXdhaXQgZGIucmVmcmVzaChkYi5vcHRpb25zLnRhcmdldCwge1xuICAgICAgICAgICAgICAgIGlnbm9yZVNlbGY6IHRydWUsXG4gICAgICAgICAgICAgICAgLy8g5Y+q5pyJIGFzc2V0cyDotYTmupDlupPlgZogZWZmZWN0IOe8luivkeWkhOeQhlxuICAgICAgICAgICAgICAgIGhvb2tzOiBuYW1lID09PSAnYXNzZXRzJyA/IHtcbiAgICAgICAgICAgICAgICAgICAgYWZ0ZXJQcmVJbXBvcnQ6IGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGF3YWl0IGFmdGVyUHJlSW1wb3J0KGRiKTtcbiAgICAgICAgICAgICAgICAgICAgfSxcbiAgICAgICAgICAgICAgICB9IDoge30sXG4gICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIGNvbnNvbGUuZGVidWcoYHJlZnJlc2ggZGIgJHtuYW1lfSBzdWNjZXNzYCk7XG4gICAgICAgIH1cbiAgICAgICAgbmV3Q29uc29sZS50cmFja1RpbWVFbmQoJ2Fzc2V0LWRiOnJlZnJlc2gtYWxsLWRhdGFiYXNlJywgeyBvdXRwdXQ6IHRydWUgfSk7XG4gICAgICAgIHRoaXMuZW1pdCgnYXNzZXRzOnJlZnJlc2gtZmluaXNoJyk7XG4gICAgICAgIHRoaXMuc3RhdGUgPSAnZnJlZSc7XG4gICAgICAgIHRoaXMuc3RlcCgpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOaHkuWIt+aWsOi1hOa6kO+8jOivt+WLv+S9v+eUqO+8jOebruWJjeeahOmAu+i+keaYr+mSiOWvuemHjeWIt+aWh+S7tuWkueWumuWItueahFxuICAgICAqIEBwYXJhbSBmaWxlIFxuICAgICAqL1xuICAgIHB1YmxpYyBhc3luYyBhdXRvUmVmcmVzaEFzc2V0TGF6eShwYXRoT3JVcmxPclVVSUQ6IHN0cmluZykge1xuICAgICAgICBpZiAoIXRoaXMud2FpdGluZ1JlZnJlc2hBc3NldC5pbmNsdWRlcyhwYXRoT3JVcmxPclVVSUQpKSB7XG4gICAgICAgICAgICB0aGlzLndhaXRpbmdSZWZyZXNoQXNzZXQucHVzaChwYXRoT3JVcmxPclVVSUQpO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5hdXRvUmVmcmVzaFRpbWVyICYmIGNsZWFyVGltZW91dCh0aGlzLmF1dG9SZWZyZXNoVGltZXIpO1xuICAgICAgICByZXR1cm4gbmV3IFByb21pc2UoKHJlc29sdmUpID0+IHtcbiAgICAgICAgICAgIHRoaXMuYXV0b1JlZnJlc2hUaW1lciA9IHNldFRpbWVvdXQoYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgICAgIGNvbnN0IHRhc2tJZCA9ICdhdXRvUmVmcmVzaEFzc2V0TGF6eScgKyBEYXRlLm5vdygpO1xuICAgICAgICAgICAgICAgIHRoaXMuYXNzZXRCdXN5VGFzay5hZGQodGFza0lkKTtcbiAgICAgICAgICAgICAgICBjb25zdCBmaWxlcyA9IEpTT04ucGFyc2UoSlNPTi5zdHJpbmdpZnkodGhpcy53YWl0aW5nUmVmcmVzaEFzc2V0KSk7XG4gICAgICAgICAgICAgICAgdGhpcy53YWl0aW5nUmVmcmVzaEFzc2V0Lmxlbmd0aCA9IDA7XG4gICAgICAgICAgICAgICAgYXdhaXQgUHJvbWlzZS5hbGwoZmlsZXMubWFwKChmaWxlOiBzdHJpbmcpID0+IGFzc2V0ZGIucmVmcmVzaChmaWxlKSkpO1xuICAgICAgICAgICAgICAgIHRoaXMuYXNzZXRCdXN5VGFzay5kZWxldGUodGFza0lkKTtcbiAgICAgICAgICAgICAgICB0aGlzLnN0ZXAoKTtcbiAgICAgICAgICAgICAgICByZXNvbHZlKHRydWUpO1xuICAgICAgICAgICAgfSwgMTAwKTtcbiAgICAgICAgfSk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5oGi5aSN6KKr5pqC5YGc55qE5pWw5o2u5bqTXG4gICAgICogQHJldHVybnMgXG4gICAgICovXG4gICAgYXN5bmMgcmVzdW1lKCk6IFByb21pc2U8Ym9vbGVhbj4ge1xuICAgICAgICBpZiAoIXRoaXMuaGFzUGF1c2UgJiYgIXRoaXMuc3RhcnRQYXVzZSkge1xuICAgICAgICAgICAgcmV0dXJuIHRydWU7XG4gICAgICAgIH1cbiAgICAgICAgdGhpcy5oYXNQYXVzZSA9IGZhbHNlO1xuICAgICAgICB0aGlzLnN0YXJ0UGF1c2UgPSBmYWxzZTtcbiAgICAgICAgdGhpcy5lbWl0KCdhc3NldHM6cmVzdW1lJyk7XG4gICAgICAgIGF3YWl0IHRoaXMuc3RlcCgpO1xuICAgICAgICByZXR1cm4gdHJ1ZTtcbiAgICB9XG5cbiAgICBhc3luYyBhZGRUYXNrKGZ1bmM6IEZ1bmN0aW9uLCBhcmdzOiBhbnlbXSk6IFByb21pc2U8YW55PiB7XG4gICAgICAgIGlmICh0aGlzLmlzUGF1c2UgfHwgdGhpcy5zdGF0ZSA9PT0gJ2J1c3knKSB7XG4gICAgICAgICAgICBjb25zb2xlLmxvZyhpMThuLnQoJ2Fzc2V0cy5hc3NldF9kX2JfcGF1c2VfdGlwcycsXG4gICAgICAgICAgICAgICAgeyBvcGVyYXRlOiBmdW5jLm5hbWUgfVxuICAgICAgICAgICAgKSk7XG4gICAgICAgICAgICByZXR1cm4gbmV3IFByb21pc2UoKHJlc29sdmUpID0+IHtcbiAgICAgICAgICAgICAgICB0aGlzLl9hZGRUYXNrVG9RdWV1ZSh7XG4gICAgICAgICAgICAgICAgICAgIGZ1bmMsXG4gICAgICAgICAgICAgICAgICAgIGFyZ3M6IGFyZ3MsXG4gICAgICAgICAgICAgICAgICAgIHJlc29sdmUsXG4gICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gYXdhaXQgZnVuYyguLi5hcmdzKTtcbiAgICB9XG5cbiAgICBwcml2YXRlIF9hZGRUYXNrVG9RdWV1ZSh0YXNrOiBJV2FpdGluZ1Rhc2spIHtcbiAgICAgICAgY29uc3QgbGFzdCA9IHRoaXMud2FpdGluZ1Rhc2tRdWV1ZVt0aGlzLndhaXRpbmdUYXNrUXVldWUubGVuZ3RoIC0gMV07XG4gICAgICAgIGNvbnN0IGN1clRhc2s6IElXYWl0aW5nVGFza0luZm8gPSB7XG4gICAgICAgICAgICBmdW5jOiB0YXNrLmZ1bmMsXG4gICAgICAgICAgICBhcmdzOiB0YXNrLmFyZ3MsXG4gICAgICAgIH07XG4gICAgICAgIGlmICh0YXNrLnJlc29sdmUpIHtcbiAgICAgICAgICAgIGN1clRhc2sucmVzb2x2ZXMgPSBbdGFzay5yZXNvbHZlXTtcbiAgICAgICAgfVxuICAgICAgICBpZiAoIWxhc3QpIHtcbiAgICAgICAgICAgIHRoaXMud2FpdGluZ1Rhc2tRdWV1ZS5wdXNoKGN1clRhc2spO1xuICAgICAgICAgICAgdGhpcy5zdGVwKCk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cblxuICAgICAgICAvLyDkuI3kuIDmoLfnmoTku7vliqHmt7vliqDov5vpmJ/liJdcbiAgICAgICAgaWYgKGxhc3QuZnVuYy5uYW1lICE9PSBjdXJUYXNrLmZ1bmMubmFtZSB8fCBjdXJUYXNrLmFyZ3MudG9TdHJpbmcoKSAhPT0gbGFzdC5hcmdzLnRvU3RyaW5nKCkpIHtcbiAgICAgICAgICAgIHRoaXMud2FpdGluZ1Rhc2tRdWV1ZS5wdXNoKGN1clRhc2spO1xuICAgICAgICAgICAgdGhpcy5zdGVwKCk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cbiAgICAgICAgLy8g5bCG5LiA5qC355qE5Lu75Yqh5ZCI5bm2XG4gICAgICAgIGlmICghdGFzay5yZXNvbHZlKSB7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cblxuICAgICAgICBpZiAobGFzdC5yZXNvbHZlcykge1xuICAgICAgICAgICAgbGFzdC5yZXNvbHZlcy5wdXNoKHRhc2sucmVzb2x2ZSk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBsYXN0LnJlc29sdmVzID0gY3VyVGFzay5yZXNvbHZlcztcbiAgICAgICAgfVxuICAgICAgICB0aGlzLnN0ZXAoKTtcbiAgICB9XG5cbiAgICBhc3luYyBzdGVwKCkge1xuICAgICAgICAvLyDlrZjlnKjnrYnlvoXnmoQgaGFuZGxlIOWFiOWkhOeQhuWbnuiwg1xuICAgICAgICBpZiAodGhpcy5zdGFydFBhdXNlICYmIHRoaXMud2FpdFBhdXNlSGFuZGxlKSB7XG4gICAgICAgICAgICB0aGlzLndhaXRQYXVzZUhhbmRsZSh0cnVlKTtcbiAgICAgICAgICAgIHRoaXMud2FpdFBhdXNlSGFuZGxlID0gdW5kZWZpbmVkO1xuICAgICAgICB9XG4gICAgICAgIC8vIGRiIOaaguWBnOaXtu+8jOS4jeWkhOeQhuetieW+heS7u+WKoVxuICAgICAgICBpZiAodGhpcy5pc1BhdXNlIHx8ICF0aGlzLndhaXRpbmdUYXNrUXVldWUubGVuZ3RoIHx8IHRoaXMuc3RhdGUgPT09ICdidXN5Jykge1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG4gICAgICAgIC8vIOa3seaLt+i0neS7pemBv+WFjeWcqOWkhOeQhueahOi/h+eoi+S4reaMgee7reaUtuWIsOS7u+WKoVxuICAgICAgICBsZXQgd2FpdGluZ1Rhc2tRdWV1ZSA9IEFycmF5LmZyb20odGhpcy53YWl0aW5nVGFza1F1ZXVlKTtcbiAgICAgICAgY29uc3QgbGFzdFdhaXRpbmdRdWV1ZTogSVdhaXRpbmdUYXNrSW5mb1tdID0gW107XG4gICAgICAgIC8vIOW9k+WQjOaXtuaciei1hOa6kOaTjeS9nOS4juaVtOS9k+eahOajgOafpeWIt+aWsOS7u+WKoeaXtu+8jOS8mOWFiOaJp+ihjOi1hOa6kOaTjeS9nOS7u+WKoVxuICAgICAgICB3YWl0aW5nVGFza1F1ZXVlID0gd2FpdGluZ1Rhc2tRdWV1ZS5maWx0ZXIoKHRhc2spID0+IHtcbiAgICAgICAgICAgIGlmICghdGhpcy5hc3NldEJ1c3kgfHwgKHRoaXMuYXNzZXRCdXN5ICYmIHRhc2suZnVuYy5uYW1lICE9PSAnX3JlZnJlc2gnKSkge1xuICAgICAgICAgICAgICAgIHJldHVybiB0cnVlO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgbGFzdFdhaXRpbmdRdWV1ZS5wdXNoKHRhc2spO1xuICAgICAgICAgICAgcmV0dXJuIGZhbHNlO1xuICAgICAgICB9KTtcbiAgICAgICAgdGhpcy53YWl0aW5nVGFza1F1ZXVlID0gbGFzdFdhaXRpbmdRdWV1ZTtcbiAgICAgICAgZm9yIChsZXQgaW5kZXggPSAwOyBpbmRleCA8IHdhaXRpbmdUYXNrUXVldWUubGVuZ3RoOyBpbmRleCsrKSB7XG4gICAgICAgICAgICBjb25zdCB0YXNrID0gd2FpdGluZ1Rhc2tRdWV1ZVtpbmRleF07XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIGlmICh0YXNrLmZ1bmMubmFtZSA9PT0gJ19yZWZyZXNoJyAmJiB0aGlzLmFzc2V0QnVzeSkge1xuICAgICAgICAgICAgICAgICAgICAvLyDmsqHmnInmiafooYznmoTku7vliqHloZ7lm57pmJ/liJdcbiAgICAgICAgICAgICAgICAgICAgdGhpcy53YWl0aW5nVGFza1F1ZXVlLnB1c2godGFzayk7XG4gICAgICAgICAgICAgICAgICAgIGNvbnRpbnVlO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBjb25zdCByZXMgPSBhd2FpdCB0YXNrLmZ1bmMoLi4udGFzay5hcmdzKTtcbiAgICAgICAgICAgICAgICBpZiAoIXRhc2sucmVzb2x2ZXMpIHtcbiAgICAgICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB0YXNrLnJlc29sdmVzLmZvckVhY2goKHJlc29sdmUpID0+IHJlc29sdmUocmVzKSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUud2FybihlcnJvcik7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICAvLyDlvZPliY0gc3RlcCDnmoTlpITnkIbku7vliqHlrozmiJDljbPlj6/nu5PmnZ/vvIzliankvZnku7vliqHkvJrlnKjkuIvkuIDmrKEgc3RlcCDkuK3lpITnkIZcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDmmoLlgZzmlbDmja7lupNcbiAgICAgKiBAcGFyYW0gc291cmNlIOadpea6kOagh+ivhlxuICAgICAqIEByZXR1cm5zIFxuICAgICAqL1xuICAgIGFzeW5jIHBhdXNlKHNvdXJjZSA9ICd1bmtvd24nKSB7XG4gICAgICAgIHRoaXMuc3RhcnRQYXVzZSA9IHRydWU7XG4gICAgICAgIC8vIOWPquimgeW9k+WJjeW6leWxguayoeacieato+WcqOWkhOeQhueahOi1hOa6kOmDveinhuS4uui1hOa6kOi/m+WFpeWPr+aaguWBnOeKtuaAgVxuICAgICAgICBpZiAoIXRoaXMuaXNCdXN5KCkpIHtcbiAgICAgICAgICAgIHRoaXMuaGFzUGF1c2UgPSB0cnVlO1xuICAgICAgICAgICAgdGhpcy5lbWl0KCdhc3NldHM6cGF1c2UnLCBzb3VyY2UpO1xuICAgICAgICAgICAgY29uc29sZS5sb2coYEFzc2V0IERCIGlzIHBhdXNlZCB3aXRoICR7c291cmNlfSFgKTtcbiAgICAgICAgICAgIHJldHVybiB0cnVlO1xuICAgICAgICB9XG4gICAgICAgIGlmICghdGhpcy5oYXNQYXVzZSkge1xuICAgICAgICAgICAgcmV0dXJuIHRoaXMud2FpdFBhdXNlUHJvbWlzZVRhc2s7XG4gICAgICAgIH1cbiAgICAgICAgdGhpcy53YWl0UGF1c2VQcm9taXNlVGFzayA9IG5ldyBQcm9taXNlKChyZXNvbHZlKSA9PiB7XG4gICAgICAgICAgICB0aGlzLndhaXRQYXVzZUhhbmRsZSA9ICgpID0+IHtcbiAgICAgICAgICAgICAgICB0aGlzLndhaXRQYXVzZVByb21pc2VUYXNrID0gdW5kZWZpbmVkO1xuICAgICAgICAgICAgICAgIHRoaXMuZW1pdCgnYXNzZXRzOnBhdXNlJywgc291cmNlKTtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmxvZyhgQXNzZXQgREIgaXMgcGF1c2VkIHdpdGggJHtzb3VyY2V9IWApO1xuICAgICAgICAgICAgICAgIHRoaXMuaGFzUGF1c2UgPSB0cnVlO1xuICAgICAgICAgICAgICAgIHJlc29sdmUodHJ1ZSk7XG4gICAgICAgICAgICB9O1xuICAgICAgICB9KTtcbiAgICAgICAgLy8gMiDliIbpkp/nmoTotoXml7bml7bpl7TvvIzotoXov4foh6rliqjov5Tlm57lm57osINcbiAgICAgICAgc2V0VGltZW91dCgoKSA9PiB7XG4gICAgICAgICAgICB0aGlzLndhaXRQYXVzZVByb21pc2VUYXNrICYmIGRlY2lkZVByb21pc2VTdGF0ZSh0aGlzLndhaXRQYXVzZVByb21pc2VUYXNrKS50aGVuKHN0YXRlID0+IHtcbiAgICAgICAgICAgICAgICBpZiAoc3RhdGUgPT09IFBST01JU0VfU1RBVEUuUEVORElORykge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLmhhc1BhdXNlID0gdHJ1ZTtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5lbWl0KCdhc3NldHM6cGF1c2UnLCBzb3VyY2UpO1xuICAgICAgICAgICAgICAgICAgICB0aGlzLndhaXRQYXVzZUhhbmRsZSEoKTtcbiAgICAgICAgICAgICAgICAgICAgY29uc29sZS5kZWJ1ZygnUGF1c2UgYXNzZXQgZGIgdGltZSBvdXQnKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfSwgMjAwMCAqIDYwKTtcbiAgICAgICAgcmV0dXJuIHRoaXMud2FpdFBhdXNlUHJvbWlzZVRhc2s7XG4gICAgfVxufVxuXG5jb25zdCBhc3NldERCTWFuYWdlciA9IG5ldyBBc3NldERCTWFuYWdlcigpO1xuZXhwb3J0IGRlZmF1bHQgYXNzZXREQk1hbmFnZXI7XG4oZ2xvYmFsVGhpcyBhcyBhbnkpLmFzc2V0REJNYW5hZ2VyID0gYXNzZXREQk1hbmFnZXI7XG5cbmZ1bmN0aW9uIHBhdGNoQXNzZXREQkluZm8oY29uZmlnOiBBc3NldERCUmVnaXN0ZXJJbmZvKTogSUFzc2V0REJJbmZvIHtcbiAgICByZXR1cm4ge1xuICAgICAgICBuYW1lOiBjb25maWcubmFtZSxcbiAgICAgICAgdGFyZ2V0OiBVdGlscy5QYXRoLm5vcm1hbGl6ZShjb25maWcudGFyZ2V0KSxcbiAgICAgICAgcmVhZG9ubHk6ICEhY29uZmlnLnJlYWRvbmx5LFxuXG4gICAgICAgIHRlbXA6IGNvbmZpZy50ZW1wIHx8IFV0aWxzLlBhdGgubm9ybWFsaXplKGpvaW4oQXNzZXREQk1hbmFnZXIudGVtcFJvb3QsICdhc3NldC1kYicsIGNvbmZpZy5uYW1lKSksXG4gICAgICAgIGxpYnJhcnk6IGNvbmZpZy5saWJyYXJ5IHx8IEFzc2V0REJNYW5hZ2VyLmxpYnJhcnlSb290LFxuXG4gICAgICAgIGxldmVsOiA0LFxuICAgICAgICBnbG9iTGlzdDogYXNzZXRDb25maWcuZGF0YS5nbG9iTGlzdCxcbiAgICAgICAgaWdub3JlRmlsZXM6IFtdLFxuICAgICAgICB2aXNpYmxlOiBjb25maWcudmlzaWJsZSxcbiAgICAgICAgc3RhdGU6ICdub25lJyxcbiAgICAgICAgcHJlSW1wb3J0RXh0TGlzdDogY29uZmlnLnByZUltcG9ydEV4dExpc3QgfHwgW10sXG4gICAgfTtcbn1cblxuLy8gVE9ETyDmjpLpmJ/pmJ/liJflgZrlkIjlubZcbi8vIGNsYXNzIEF1dG9NZXJnZVF1ZXVlIGV4dGVuZHMgQXJyYXkge1xuLy8gICAgIGFkZChpdGVtOiBJV2FpdGluZ1Rhc2spIHtcbi8vICAgICAgICAgY29uc3QgbGFzdFRhc2sgPSB0aGlzW3RoaXMubGVuZ3RoIC0gMV07XG4vLyAgICAgICAgIC8vIOiHquWKqOWQiOW5tuWSjOS4iuS4gOS4quS7u+WKoeS4gOagt+eahFxuLy8gICAgICAgICBpZiAoIWxhc3RUYXNrIHx8ICFsb2Rhc2guaXNFcXVhbCh7bmFtZTogaXRlbS5uYW1lLCBhcmdzOiBpdGVtLmFyZ3N9LCB7bmFtZTogbGFzdFRhc2submFtZSwgYXJnczogbGFzdFRhc2suYXJnc30pKSB7XG4vLyAgICAgICAgICAgICByZXR1cm4gdGhpcy5wdXNoKGl0ZW0pO1xuLy8gICAgICAgICB9XG4vLyAgICAgICAgIGlmICghaXRlbS5yZXNvbHZlKSB7XG4vLyAgICAgICAgICAgICByZXR1cm4gdGhpcy5sZW5ndGggLSAxO1xuLy8gICAgICAgICB9XG4vLyAgICAgICAgIGxhc3RUYXNrLnJlc29sdmVzID0gbGFzdFRhc2sucmVzb2x2ZXMgPyBbXSA6IGxhc3RUYXNrLnJlc29sdmVzO1xuLy8gICAgICAgICBsYXN0VGFzay5yZXNvbHZlICYmIGxhc3RUYXNrLnJlc29sdmVzLnB1c2gobGFzdFRhc2sucmVzb2x2ZSk7XG4vLyAgICAgICAgIGxhc3RUYXNrLnJlc29sdmVzLnB1c2goaXRlbS5yZXNvbHZlKTtcbi8vICAgICB9XG4vLyB9XG5cbmNvbnN0IGxheWVyTWFzazogbnVtYmVyW10gPSBbXTtcbmZvciAobGV0IGkgPSAwOyBpIDw9IDE5OyBpKyspIHtcbiAgICBsYXllck1hc2tbaV0gPSAxIDw8IGk7XG59XG5cbmNvbnN0IGRlZmF1bHRQcmVJbXBvcnRFeHRMaXN0ID0gWycudHMnLCAnLmNodW5rJywgJy5lZmZlY3QnXTtcblxuZnVuY3Rpb24gZ2V0UHJlSW1wb3J0ZXJIYW5kbGVyKHByZUltcG9ydEV4dExpc3Q/OiBzdHJpbmdbXSkge1xuICAgIGlmICghcHJlSW1wb3J0RXh0TGlzdCB8fCAhcHJlSW1wb3J0RXh0TGlzdC5sZW5ndGgpIHtcbiAgICAgICAgcHJlSW1wb3J0RXh0TGlzdCA9IGRlZmF1bHRQcmVJbXBvcnRFeHRMaXN0O1xuICAgIH0gZWxzZSB7XG4gICAgICAgIHByZUltcG9ydEV4dExpc3QgPSBBcnJheS5mcm9tKG5ldyBTZXQocHJlSW1wb3J0RXh0TGlzdC5jb25jYXQoZGVmYXVsdFByZUltcG9ydEV4dExpc3QpKSk7XG4gICAgfVxuXG4gICAgcmV0dXJuIGZ1bmN0aW9uIChmaWxlOiBzdHJpbmcpIHtcbiAgICAgICAgLy8gSEFDSyDnlKjkuo7mjIflrprpg6jliIbotYTmupDkvJjlhYjlr7zlhaVcbiAgICAgICAgY29uc3QgZXh0ID0gZXh0bmFtZShmaWxlKTtcbiAgICAgICAgaWYgKCFleHQpIHtcbiAgICAgICAgICAgIHJldHVybiB0cnVlO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgcmV0dXJuIHByZUltcG9ydEV4dExpc3QuaW5jbHVkZXMoZXh0KTtcbiAgICAgICAgfVxuICAgIH07XG59XG5cbmNvbnN0IGFmdGVyU2NhbiA9IGFzeW5jIGZ1bmN0aW9uIChmaWxlczogc3RyaW5nW10pIHtcbiAgICBsZXQgZGlySW5kZXggPSAwO1xuICAgIGxldCBjaHVua0luZGV4ID0gMDtcbiAgICBsZXQgZWZmZWN0SW5kZXggPSAwO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgZmlsZXMubGVuZ3RoOyBpKyspIHtcbiAgICAgICAgY29uc3QgZmlsZSA9IGZpbGVzW2ldO1xuICAgICAgICBjb25zdCBleHQgPSBleHRuYW1lKGZpbGUpO1xuICAgICAgICBpZiAoIWV4dCkge1xuICAgICAgICAgICAgZmlsZXMuc3BsaWNlKGksIDEpO1xuICAgICAgICAgICAgZmlsZXMuc3BsaWNlKGRpckluZGV4LCAwLCBmaWxlKTtcbiAgICAgICAgICAgIGRpckluZGV4ICs9IDE7XG4gICAgICAgIH0gZWxzZSBpZiAoZXh0ID09PSAnLmNodW5rJykge1xuICAgICAgICAgICAgZmlsZXMuc3BsaWNlKGksIDEpO1xuICAgICAgICAgICAgZmlsZXMuc3BsaWNlKGRpckluZGV4ICsgY2h1bmtJbmRleCwgMCwgZmlsZSk7XG4gICAgICAgICAgICBjaHVua0luZGV4ICs9IDE7XG4gICAgICAgIH0gZWxzZSBpZiAoZXh0ID09PSAnLmVmZmVjdCcpIHtcbiAgICAgICAgICAgIGZpbGVzLnNwbGljZShpLCAxKTtcbiAgICAgICAgICAgIGZpbGVzLnNwbGljZShkaXJJbmRleCArIGNodW5rSW5kZXggKyBlZmZlY3RJbmRleCwgMCwgZmlsZSk7XG4gICAgICAgICAgICBlZmZlY3RJbmRleCArPSAxO1xuICAgICAgICB9XG4gICAgfVxufTtcblxuYXN5bmMgZnVuY3Rpb24gYWZ0ZXJQcmVJbXBvcnQoZGI6IGFzc2V0ZGIuQXNzZXREQikge1xuICAgIC8vIOWFiOaKiuW3suaUtumbhueahOS7u+WKoemYn+WIl++8iHByZUltcG9ydGVySGFuZGxlciDov4fmu6Tlh7rmnaXnmoTpgqPpg6jliIbotYTmupDnsbvlnovvvInlhoXlrrnkvJjlhYjlr7zlhaXmiafooYzlrozmr5VcbiAgICBkYi50YXNrTWFuYWdlci5zdGFydCgpO1xuICAgIGF3YWl0IGRiLnRhc2tNYW5hZ2VyLndhaXRRdWV1ZSgpO1xuICAgIGRiLnRhc2tNYW5hZ2VyLnN0b3AoKTtcbn1cblxuYXN5bmMgZnVuY3Rpb24gYWZ0ZXJTdGFydERCKGRiSW5mb01hcDogUmVjb3JkPHN0cmluZywgSUFzc2V0REJJbmZvPikge1xuICAgIGF3YWl0IGNvbXBpbGVFZmZlY3QoKTtcbiAgICAvLyDlkK/liqjmlbDmja7lupPlkI7vvIzmiZPlvIAgZWZmZWN0IOWvvOWFpeWQjueahOiHquWKqOmHjeaWsOeUn+aIkCBlZmZlY3QuYmluIOW8gOWFs1xuICAgIGF3YWl0IHN0YXJ0QXV0b0dlbkVmZmVjdEJpbigpO1xuXG5cbiAgICAvLyDohJrmnKzns7vnu5/mnKrop6blj5HmnoTlu7rvvIzlkK/liqjohJrmnKzmnoTlu7rmtYHnqItcbiAgICBpZiAoIXNjcmlwdGluZy5pc1RhcmdldFJlYWR5KCdlZGl0b3InKSkge1xuICAgICAgICBjb25zdCBvcHRpb25zOiBRdWVyeUFzc2V0c09wdGlvbiA9IHtcbiAgICAgICAgICAgIGNjVHlwZTogJ2NjLlNjcmlwdCcsXG4gICAgICAgIH07XG4gICAgICAgIC8vIFRPRE8g5bqV5bGCIGFzc2V0REIg5pSv5oyB5p+l6K+i6L+H5ruk5ZCO77yM5bCx5Y+v5Lul56e76Zmk6L+Z6YeM55qEIGdsb2JhbFRoaXMuYXNzZXRRdWVyeVxuICAgICAgICBjb25zdCBhc3NldEluZm9zID0gZ2xvYmFsVGhpcy5hc3NldFF1ZXJ5LnF1ZXJ5QXNzZXRJbmZvcyhvcHRpb25zLCBbJ21ldGEnLCAndXJsJywgJ2ZpbGUnLCAnaW1wb3J0ZXInLCAndHlwZSddKSBhcyBJQXNzZXRJbmZvW107XG4gICAgICAgIGZvciAoY29uc3QgYXNzZXRJbmZvIG9mIGFzc2V0SW5mb3MpIHtcbiAgICAgICAgICAgIGNvbnN0IGFzc2V0Q2hhbmdlOiBBc3NldENoYW5nZUluZm8gPSB7XG4gICAgICAgICAgICAgICAgdHlwZTogQXNzZXRBY3Rpb25FbnVtLmFkZCxcbiAgICAgICAgICAgICAgICB1dWlkOiBhc3NldEluZm8udXVpZCxcbiAgICAgICAgICAgICAgICBmaWxlUGF0aDogYXNzZXRJbmZvLmZpbGUsXG4gICAgICAgICAgICAgICAgaW1wb3J0ZXI6IGFzc2V0SW5mby5pbXBvcnRlcixcbiAgICAgICAgICAgICAgICB1c2VyRGF0YTogYXNzZXRJbmZvLm1ldGE/LnVzZXJEYXRhIHx8IHt9LFxuICAgICAgICAgICAgfTtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgLy8g57yW6K+R5oql6ZSZ5Lya5oqb5byC5bi477yM5LiN6IO95b2x5ZON5ZCv5Yqo5rWB56iLXG4gICAgICAgICAgICAgICAgYXdhaXQgc2NyaXB0aW5nLmNvbXBpbGVTY3JpcHRzKFthc3NldENoYW5nZV0pO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKGVycm9yKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgIH1cbiAgICAvLyDnm67liY3nu5PmnoTph4zvvIzmsqHmnInlhbPpl63mlbDmja7lupPnmoTpgLvovpFcbn0iXX0=