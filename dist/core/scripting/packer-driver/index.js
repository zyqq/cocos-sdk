"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PackerDriver = void 0;
const path_1 = __importDefault(require("path"));
const fs_extra_1 = __importDefault(require("fs-extra"));
const url_1 = require("url");
const perf_hooks_1 = require("perf_hooks");
const prerequisite_imports_1 = require("./prerequisite-imports");
const utils_1 = require("@cocos/lib-programming/dist/utils");
const ccbuild_1 = require("@cocos/ccbuild");
const asserts_1 = require("../utils/asserts");
const query_shared_settings_1 = require("../shared/query-shared-settings");
const quick_pack_1 = require("@cocos/creator-programming-quick-pack/lib/quick-pack");
const mod_lo_1 = require("@cocos/creator-programming-mod-lo/lib/mod-lo");
const asset_db_interop_1 = require("./asset-db-interop");
const asset_1 = require("@cocos/asset-db/libs/asset");
const logger_1 = require("./logger");
const language_service_1 = require("../language-service");
const delegate_1 = require("../utils/delegate");
const json5_1 = __importDefault(require("json5"));
const minimatch_1 = __importDefault(require("minimatch"));
const fs_1 = require("fs");
const utils_2 = require("../../assets/utils");
const utils_3 = require("../../builder/worker/builder/utils");
const intelligence_1 = require("../intelligence");
const event_emitter_1 = require("../event-emitter");
const path_2 = __importDefault(require("path"));
const VERSION = '20';
const featureUnitModulePrefix = 'cce:/internal/x/cc-fu/';
const useEditorFolderFeature = false; // TODO: 之后正式接入编辑器 Editor 目录后移除这个开关
function getEditorPatterns(dbInfos) {
    const editorPatterns = [];
    for (const info of dbInfos) {
        const dbEditorPattern = path_1.default.join(info.target, '**', 'editor', '**/*');
        editorPatterns.push(dbEditorPattern);
    }
    return editorPatterns;
}
function getCCEModuleIDs(cceModuleMap) {
    return Object.keys(cceModuleMap).filter(id => id !== 'mapLocation');
}
async function wrapToSetImmediateQueue(thiz, fn, ...args) {
    return new Promise((resolve, reject) => {
        // 注意：Editor.Message.broadcast 内部会使用 setImmediate 延时广播事件。
        // 如果在 broadcast 之后调用了比较耗时的操作，那么消息会在耗时操作后才被收到。
        // 因此这里使用 setImmediate 来转换同步函数为异步，保证转换的函数在 broadcast 消息被收到后再执行。
        setImmediate(() => {
            try {
                resolve(fn.apply(thiz, args));
            }
            catch (e) {
                reject(e);
            }
        });
    });
}
/**
 * Packer 驱动器。
 * - 底层用 QuickPack 快速打包模块相关的资源。
 * - 监听涉及到的所有模块变动并重进行打包，包括：
 *   - asset-db 代码相关资源的变动。
 *   - 引擎设置变动。
 * - 产出是可以进行加载的模块资源，包括模块、Source map等；需要使用 QuickPackLoader 对这些模块资源进行加载和访问。
 */
class PackerDriver {
    languageService = null;
    static _instance = null;
    static getInstance() {
        (0, asserts_1.asserts)(PackerDriver._instance, 'PackerDriver is not created yet. Please call PackerDriver.create first.');
        return PackerDriver._instance;
    }
    /**
     * 重置 PackerDriver 单例，用于项目切换
     */
    static reset() {
        if (PackerDriver._instance) {
            PackerDriver._instance.languageService = null;
        }
        PackerDriver._instance = null;
        PackerDriver._cceModuleMap = null;
        console.log('[PackerDriver] reset completed');
    }
    /**
     * 创建 Packer 驱动器。
     */
    static async create(projectPath, engineTsPath) {
        await query_shared_settings_1.scriptConfig.init();
        const tsBuilder = new intelligence_1.TypeScriptConfigBuilder(projectPath, engineTsPath);
        PackerDriver._cceModuleMap = PackerDriver.queryCCEModuleMap();
        const baseWorkspace = path_1.default.join(tsBuilder.getTempPath(), 'programming', 'packer-driver');
        const versionFile = path_1.default.join(baseWorkspace, 'VERSION');
        const targetWorkspaceBase = path_1.default.join(baseWorkspace, 'targets');
        const debugLogFile = path_1.default.join(baseWorkspace, 'logs', 'debug.log');
        const targets = {};
        const verbose = true;
        if (await fs_extra_1.default.pathExists(debugLogFile)) {
            try {
                await fs_extra_1.default.unlink(debugLogFile);
            }
            catch (err) {
                console.warn(`Failed to reset log file: ${debugLogFile}`);
            }
        }
        const logger = new logger_1.PackerDriverLogger(debugLogFile);
        logger.debug(new Date().toLocaleString());
        logger.debug(`Project: ${projectPath}`);
        logger.debug(`Targets: ${Object.keys(predefinedTargets)}`);
        const incrementalRecord = await PackerDriver._createIncrementalRecord(logger);
        await PackerDriver._validateIncrementalRecord(incrementalRecord, versionFile, targetWorkspaceBase, logger);
        const loadMappings = {
            'cce:/internal/code-quality/': (0, url_1.pathToFileURL)(path_1.default.join(__dirname, '../..', '..', '..', 'static', 'scripting', 'builtin-mods', 'code-quality', '/')).href,
        };
        const statsQuery = await ccbuild_1.StatsQuery.create(engineTsPath);
        const emptyEngineIndexModuleSource = statsQuery.evaluateIndexModuleSource([]);
        const crOptions = {
            moduleRequestFilter: [/^cc\.?.*$/g],
            reporter: {
                moduleName: 'cce:/internal/code-quality/cr.mjs',
                functionName: 'report',
            },
        };
        for (const [targetId, target] of Object.entries(predefinedTargets)) {
            logger.debug(`Initializing target [${target.name}]`);
            const modLoExternals = [
                'cc/env',
                'cc/userland/macro',
                ...getCCEModuleIDs(PackerDriver._cceModuleMap), // 设置编辑器导出的模块为外部模块
            ];
            modLoExternals.push(...statsQuery.getFeatureUnits().map((featureUnit) => `${featureUnitModulePrefix}${featureUnit}`));
            let browsersListTargets = target.browsersListTargets;
            if (targetId === 'preview' && incrementalRecord.config.previewTarget) {
                browsersListTargets = incrementalRecord.config.previewTarget;
                logger.debug(`Use specified preview browserslist target: ${browsersListTargets}`);
            }
            const modLo = new mod_lo_1.ModLo({
                targets: browsersListTargets,
                loose: incrementalRecord.config.loose,
                guessCommonJsExports: incrementalRecord.config.guessCommonJsExports,
                useDefineForClassFields: incrementalRecord.config.useDefineForClassFields,
                allowDeclareFields: incrementalRecord.config.allowDeclareFields,
                cr: crOptions,
                _compressUUID(uuid) {
                    return (0, utils_3.compressUuid)(uuid, false);
                },
                logger,
                checkObsolete: true,
                importRestrictions: PackerDriver._importRestrictions,
                preserveSymlinks: incrementalRecord.config.preserveSymlinks,
            });
            modLo.setExtraExportsConditions(incrementalRecord.config.exportsConditions);
            modLo.setExternals(modLoExternals);
            modLo.setLoadMappings(loadMappings);
            const targetWorkspace = path_1.default.join(targetWorkspaceBase, targetId);
            const quickPack = new quick_pack_1.QuickPack({
                modLo,
                origin: projectPath,
                workspace: targetWorkspace,
                logger,
                verbose,
            });
            logger.debug('Loading cache');
            const t1 = perf_hooks_1.performance.now();
            await quickPack.loadCache();
            const t2 = perf_hooks_1.performance.now();
            logger.debug(`Loading cache costs ${t2 - t1}ms.`);
            let engineIndexModule;
            if (target.isEditor) {
                const features = await PackerDriver._getEngineFeaturesShippedInEditor(statsQuery);
                logger.debug(`Engine features shipped in editor: ${features}`);
                engineIndexModule = {
                    source: PackerDriver._getEngineIndexModuleSource(statsQuery, features),
                    respectToFeatureSetting: false,
                };
            }
            else {
                engineIndexModule = {
                    source: emptyEngineIndexModuleSource,
                    respectToFeatureSetting: true,
                };
            }
            const quickPackLoaderContext = quickPack.createLoaderContext();
            targets[targetId] = new PackTarget({
                name: targetId,
                modLo,
                sourceMaps: target.sourceMaps,
                quickPack,
                quickPackLoaderContext,
                logger,
                engineIndexModule,
                tentativePrerequisiteImportsMod: target.isEditor ?? false,
                userImportMap: incrementalRecord.config.importMap ? {
                    json: incrementalRecord.config.importMap.json,
                    url: new url_1.URL(incrementalRecord.config.importMap.url),
                } : undefined,
            });
        }
        const packer = new PackerDriver(tsBuilder, targets, statsQuery, logger);
        PackerDriver._instance = packer;
        return packer;
    }
    static async _updateImportRestrictions(dbInfos) {
        if (!useEditorFolderFeature) {
            return;
        }
        const restrictions = PackerDriver._importRestrictions;
        restrictions.length = 0;
        const banSourcePatterns = await getEditorPatterns(dbInfos);
        banSourcePatterns.push(...getCCEModuleIDs(PackerDriver._cceModuleMap)); // 禁止从这些模块里导入
        for (let i = 0; i < dbInfos.length; ++i) {
            const targetPath = dbInfos[i].target;
            const dbPattern = path_1.default.join(targetPath, '**/*');
            const dbEditorPattern = path_1.default.join(targetPath, '**', 'editor', '**/*');
            restrictions[i] = {
                importerPatterns: [dbPattern, '!' + dbEditorPattern], // TODO: 如果需要兼容就项目，则路径不能这么配置，等编辑器提供查询接口
                banSourcePatterns,
            };
        }
    }
    static queryCCEModuleMap() {
        const cceModuleMapLocation = path_1.default.join(__dirname, '../../../../static/scripting/cce-module.jsonc');
        const cceModuleMap = json5_1.default.parse(fs_extra_1.default.readFileSync(cceModuleMapLocation, 'utf8'));
        cceModuleMap.mapLocation = cceModuleMapLocation;
        return cceModuleMap;
    }
    /**构建任务的委托，在构建之前会把委托里面的所有内容执行 */
    beforeEditorBuildDelegate = new delegate_1.AsyncDelegate();
    busy() {
        return this._building;
    }
    async updateDbInfos(dbInfo, dbChangeType) {
        const oldDbInfoSize = this._dbInfos.length;
        if (dbChangeType === asset_db_interop_1.DBChangeType.add) {
            if (!this._dbInfos.some(item => item.dbID === dbInfo.dbID)) {
                this._dbInfos.push(dbInfo);
            }
        }
        else if (dbChangeType === asset_db_interop_1.DBChangeType.remove) {
            this._dbInfos = this._dbInfos.filter(item => item.dbID !== dbInfo.dbID);
            const scriptInfos = this._assetDbInterop.removeTsScriptInfoCache(dbInfo.target);
            scriptInfos.forEach((info) => {
                this._assetChangeQueue.push({
                    type: asset_1.AssetActionEnum.delete,
                    importer: 'typescript',
                    filePath: info.filePath,
                    uuid: info.uuid,
                    isPluginScript: info.isPluginScript,
                    url: info.url,
                });
            });
        }
        if (oldDbInfoSize === this._dbInfos.length) {
            return;
        }
        const self = this;
        const update = async () => {
            PackerDriver._updateImportRestrictions(this._dbInfos);
            const assetDatabaseDomains = await this._assetDbInterop.queryAssetDomains(this._dbInfos);
            self._logger.debug('Reset databases. ' +
                `Enumerated domains: ${JSON.stringify(assetDatabaseDomains, undefined, 2)}`);
            const tsBuilder = self._tsBuilder;
            tsBuilder.setDbURLInfos(this._dbInfos);
            const realTsConfigPath = tsBuilder.getRealTsConfigPath();
            const projectPath = tsBuilder.getProjectPath();
            const compilerOptions = await tsBuilder.getCompilerOptions();
            const internalDbURLInfos = await tsBuilder.getInternalDbURLInfos();
            self.languageService = new language_service_1.LanguageServiceAdapter(realTsConfigPath, projectPath, self.beforeEditorBuildDelegate, compilerOptions, internalDbURLInfos);
            for (const target of Object.values(this._targets)) {
                target.updateDbInfos(this._dbInfos);
                await target.setAssetDatabaseDomains(assetDatabaseDomains);
            }
        };
        if (this.busy()) {
            this._beforeBuildTasks.push(() => {
                update();
            });
        }
        else {
            await update();
        }
    }
    dispatchAssetChanges(assetChange) {
        this._assetDbInterop.onAssetChange(assetChange);
    }
    /**
     * 从 asset-db 获取所有数据并构建，包含 ts 和 js 脚本。
     * AssetChange format:
     *  {
     *      type: AssetChangeType.add,
            uuid: assetInfo.uuid,
            filePath: assetInfo.file,
            url: getURL(assetInfo),
            isPluginScript: isPluginScript(meta || assetInfo.meta!),
     *  }
     * @param assetChanges 资源变更列表
     * @param taskId 任务ID，用于跟踪任务状态
     */
    async build(changeInfos, taskId) {
        const logger = this._logger;
        logger.debug('Pulling asset-db.');
        const t1 = perf_hooks_1.performance.now();
        if (changeInfos && changeInfos.length > 0) {
            changeInfos.forEach(changeInfo => {
                this._assetDbInterop.onAssetChange(changeInfo);
            });
            const assetChanges = this._assetDbInterop.getAssetChangeQueue();
            this._assetChangeQueue.push(...assetChanges);
            this._assetDbInterop.resetAssetChangeQueue();
        }
        const t2 = perf_hooks_1.performance.now();
        logger.debug(`Fetch asset-db cost: ${t2 - t1}ms.`);
        await this._startBuild(taskId);
    }
    async clearCache() {
        if (this._clearing) {
            this._logger.debug('Failed to clear cache: previous clearing have not finished yet.');
            return;
        }
        if (this.busy()) {
            this._logger.error('Failed to clear cache: the building is still working in progress.');
            return;
        }
        this._clearing = true;
        for (const [name, target] of Object.entries(this._targets)) {
            this._logger.debug(`Clear cache of target ${name}`);
            await target.clearCache();
        }
        this._logger.debug('Request build after clearing...');
        await this.build([]);
        this._clearing = false;
    }
    getQuickPackLoaderContext(targetName) {
        this._warnMissingTarget(targetName);
        if (targetName in this._targets) {
            return this._targets[targetName].quickPackLoaderContext;
        }
        else {
            return undefined;
        }
    }
    isReady(targetName) {
        this._warnMissingTarget(targetName);
        if (targetName in this._targets) {
            return this._targets[targetName].ready;
        }
        else {
            return undefined;
        }
    }
    /**
     * 获取当前正在执行的编译任务ID
     * @returns 任务ID，如果没有正在执行的任务则返回null
     */
    getCurrentTaskId() {
        return this._currentTaskId;
    }
    queryScriptDeps(queryPath) {
        const scriptPath = path_2.default.normalize(queryPath).replace(/\\/g, '/');
        this._transformDepsGraph();
        if (this._depsGraphCache[scriptPath]) {
            return Array.from(this._depsGraphCache[scriptPath]);
        }
        return [];
    }
    queryScriptUsers(queryPath) {
        const scriptPath = path_2.default.normalize(queryPath).replace(/\\/g, '/');
        this._transformDepsGraph();
        if (this._usedGraphCache[scriptPath]) {
            return Array.from(this._usedGraphCache[scriptPath]);
        }
        return [];
    }
    async shutDown() {
        await this.destroyed();
    }
    _dbInfos = [];
    _tsBuilder;
    _clearing = false;
    _targets = {};
    _logger;
    _statsQuery;
    _assetDbInterop;
    _assetChangeQueue = [];
    _building = false;
    _featureChanged = false;
    _beforeBuildTasks = [];
    _depsGraph = {};
    _needUpdateDepsCache = false;
    _usedGraphCache = {};
    _depsGraphCache = {};
    static _cceModuleMap;
    static _importRestrictions = [];
    _init = false;
    _features = [];
    _currentTaskId = null;
    constructor(builder, targets, statsQuery, logger) {
        this._tsBuilder = builder;
        this._targets = targets;
        this._statsQuery = statsQuery;
        this._logger = logger;
        this._assetDbInterop = new asset_db_interop_1.AssetDbInterop();
    }
    set features(features) {
        this._features = features;
        this._featureChanged = true;
    }
    async init(features) {
        if (this._init) {
            return;
        }
        this._init = true;
        this._features = features;
        await this._syncEngineFeatures(features);
    }
    async querySharedSettings() {
        return (0, query_shared_settings_1.querySharedSettings)(this._logger);
    }
    async destroyed() {
        this._init = false;
        await this._assetDbInterop.destroyed();
    }
    _warnMissingTarget(targetName) {
        if (!(targetName in this._targets)) {
            console.warn(`Invalid pack target: ${targetName}. Existing targets are: ${Object.keys(this._targets)}`);
        }
    }
    /**
     * 开始一次构建。
     * @param taskId 任务ID，用于跟踪任务状态
     */
    async _startBuild(taskId) {
        // 目前不能直接跳过，因为调用编译接口时是期望立即执行的，如果跳过会导致编译任务无法执行。
        // if (this._building) {
        //     this._logger.debug('Build iteration already started, skip.');
        //     return;
        // }
        this._building = true;
        this._currentTaskId = taskId || null;
        event_emitter_1.eventEmitter.emit('compile-start', 'project', taskId);
        this._logger.clear();
        this._logger.debug('Build iteration starts.\n' +
            `Number of accumulated asset changes: ${this._assetChangeQueue.length}\n` +
            `Feature changed: ${this._featureChanged}` +
            (taskId ? `\nTask ID: ${taskId}` : ''));
        if (this._featureChanged) {
            this._featureChanged = false;
            await this._syncEngineFeatures(this._features);
        }
        const assetChanges = this._assetChangeQueue;
        this._assetChangeQueue = [];
        const beforeTasks = this._beforeBuildTasks.slice();
        this._beforeBuildTasks.length = 0;
        for (const beforeTask of beforeTasks) {
            beforeTask();
        }
        await this.beforeEditorBuildDelegate.dispatch(assetChanges.filter(item => item.type === asset_1.AssetActionEnum.change));
        const nonDTSChanges = assetChanges.filter(item => !item.filePath.endsWith('.d.ts'));
        // TODO 目前并不需要多个 targets 可以简化
        for (const [, target] of Object.entries(this._targets)) {
            if (assetChanges.length !== 0) {
                await target.applyAssetChanges(nonDTSChanges);
            }
            const buildResult = await target.build();
            if (buildResult.err) {
                this._building = false;
                this._currentTaskId = null;
                this._deleteErrFile(buildResult.err.file);
                event_emitter_1.eventEmitter.emit('compiled', 'project');
                throw buildResult.err;
            }
            buildResult.depsGraph && (this._depsGraph = buildResult.depsGraph); // 更新依赖图
            this._needUpdateDepsCache = true;
        }
        this._building = false;
        this._currentTaskId = null;
        event_emitter_1.eventEmitter.emit('compiled', 'project');
    }
    _deleteErrFile(filePath) {
        if (!filePath)
            return;
        for (const [, target] of Object.entries(this._targets)) {
            target.deleteCacheFile(filePath);
        }
    }
    static async _createIncrementalRecord(logger) {
        const sharedModLoOptions = await (0, query_shared_settings_1.querySharedSettings)(logger);
        const incrementalRecord = {
            version: VERSION,
            config: {
                ...sharedModLoOptions,
            },
        };
        const previewBrowsersListConfigFile = await query_shared_settings_1.scriptConfig.getProject('previewBrowserslistConfigFile');
        if (previewBrowsersListConfigFile && previewBrowsersListConfigFile !== 'project://') {
            const previewBrowsersListConfigFilePath = (0, utils_2.url2path)(previewBrowsersListConfigFile);
            try {
                if (previewBrowsersListConfigFilePath && (0, fs_1.existsSync)(previewBrowsersListConfigFilePath)) {
                    const previewTarget = await readBrowserslistTarget(previewBrowsersListConfigFilePath);
                    if (previewTarget) {
                        incrementalRecord.config.previewTarget = previewTarget;
                    }
                }
                else {
                    logger.warn(`Preview target config file not found. ${previewBrowsersListConfigFilePath || previewBrowsersListConfigFile}`);
                }
            }
            catch (error) {
                logger.error(`Failed to load preview target config file at ${previewBrowsersListConfigFilePath || previewBrowsersListConfigFile}: ${error}`);
            }
        }
        return incrementalRecord;
    }
    static async _validateIncrementalRecord(record, recordFile, targetWorkspaceBase, logger) {
        let matched = false;
        try {
            const oldRecord = await fs_extra_1.default.readJson(recordFile);
            matched = matchObject(record, oldRecord);
            if (matched) {
                logger.debug('Incremental file seems great.');
            }
            else {
                logger.debug('[PackerDriver] Options doesn\'t match.\n' +
                    `Last: ${JSON.stringify(record, undefined, 2)}\n` +
                    `Current: ${JSON.stringify(oldRecord, undefined, 2)}`);
            }
        }
        catch (err) {
            logger.debug(`Packer deriver version file lost or format incorrect: ${err}`);
        }
        if (!matched) {
            logger.debug('Clearing out the targets...');
            await fs_extra_1.default.emptyDir(targetWorkspaceBase);
            await fs_extra_1.default.outputJson(recordFile, record, { spaces: 2 });
        }
        return matched;
    }
    static async _getEngineFeaturesShippedInEditor(statsQuery) {
        // 从 v3.8.5 开始，支持手动加载 WASM 模块，提供了 loadWasmModuleBox2D, loadWasmModuleBullet 等方法，这些方法是在 feature 入口 ( exports 目录下的文件导出的)
        // 之前剔除这些后端 feature 入口，应该是在 https://github.com/cocos/3d-tasks/issues/5747 中的建议。
        // 但实际上，编辑器环境下的引擎打包的时候，已经把所有模块打进 bundled/index.js 中，见：https://github.com/cocos/cocos-editor/blob/3.8.5/app/builtin/engine/static/engine-compiler/source/index.ts#L114 。
        // 启动引擎也执行了每个后端的代码，详见：https://github.com/cocos/cocos-editor/blob/3.8.5/app/builtin/scene/source/script/3d/manager/startup/engine/index.ts#L97 。
        // 项目 import 的 cc 在这里被加载： https://github.com/cocos/cocos-editor/blob/3.8.5/packages/lib-programming/src/executor/index.ts#L355 
        // 其包含的导出 features 是根据 _getEngineFeaturesShippedInEditor 这个当前函数返回的 features 决定的。因此，不会包含 loadWasmModuleBox2D， loadWasmModuleBullet， loadWasmModulePhysX 这几个函数。
        // 这个逻辑跟浏览器预览、构建后的运行时环境都有差异，而且没有必要，排除这些方法只会导致差异，并不能带来包体、性能方面的提升。
        return statsQuery.getFeatures();
        // const editorFeatures: string[] = statsQuery.getFeatures().filter((featureName) => {
        //     return ![
        //         'physics-ammo',
        //         'physics-builtin',
        //         'physics-cannon',
        //         'physics-physx',
        //         'physics-2d-box2d',
        //         'physics-2d-builtin',
        //     ].includes(featureName);
        // });
        // return editorFeatures;
    }
    async _syncEngineFeatures(features) {
        this._logger.debug(`Sync engine features: ${features}`);
        const engineIndexModuleSource = PackerDriver._getEngineIndexModuleSource(this._statsQuery, features);
        for (const [, target] of Object.entries(this._targets)) {
            if (target.respectToEngineFeatureSetting) {
                await target.setEngineIndexModuleSource(engineIndexModuleSource);
            }
        }
    }
    static _getEngineIndexModuleSource(statsQuery, features) {
        const featureUnits = statsQuery.getUnitsOfFeatures(features);
        const engineIndexModuleSource = statsQuery.evaluateIndexModuleSource(featureUnits, (featureUnit) => `${featureUnitModulePrefix}${featureUnit}`);
        return engineIndexModuleSource;
    }
    /**
     * 将 depsGraph 从 file 协议转成 db 路径协议。
     * 并且过滤掉一些外部模块。
     */
    _transformDepsGraph() {
        if (!this._needUpdateDepsCache) {
            return;
        }
        this._needUpdateDepsCache = false;
        const _depsGraph = {};
        const _usedGraph = {};
        for (const [scriptFilePath, depFilePaths] of Object.entries(this._depsGraph)) {
            if (!scriptFilePath.startsWith('file://')) {
                continue;
            }
            const scriptPath = (0, url_1.fileURLToPath)(scriptFilePath).replace(/\\/g, '/');
            if (!_depsGraph[scriptPath]) {
                _depsGraph[scriptPath] = new Set();
            }
            for (const path of depFilePaths) {
                if (!path.startsWith('file://')) {
                    continue;
                }
                const depPath = (0, url_1.fileURLToPath)(path).replace(/\\/g, '/');
                _depsGraph[scriptPath].add(depPath);
                if (!_usedGraph[depPath]) {
                    _usedGraph[depPath] = new Set();
                }
                _usedGraph[depPath].add(scriptPath);
            }
        }
        this._usedGraphCache = _usedGraph;
        this._depsGraphCache = _depsGraph;
    }
}
exports.PackerDriver = PackerDriver;
const engineIndexModURL = 'cce:/internal/x/cc';
const DEFAULT_PREVIEW_BROWSERS_LIST_TARGET = 'supports es6-module';
const predefinedTargets = {
    editor: {
        name: 'Editor',
        browsersListTargets: utils_1.editorBrowserslistQuery,
        sourceMaps: 'inline',
        isEditor: true,
    },
    preview: {
        name: 'Preview',
        sourceMaps: true,
        browsersListTargets: DEFAULT_PREVIEW_BROWSERS_LIST_TARGET,
    },
};
async function readBrowserslistTarget(browserslistrcPath) {
    let browserslistrcSource;
    try {
        browserslistrcSource = await fs_extra_1.default.readFile(browserslistrcPath, 'utf8');
    }
    catch (err) {
        return;
    }
    const queries = parseBrowserslistQueries(browserslistrcSource);
    if (queries.length === 0) {
        return;
    }
    return queries.join(' or ');
    function parseBrowserslistQueries(source) {
        const queries = [];
        for (const line of source.split('\n')) {
            const iSharp = line.indexOf('#');
            const lineTrimmed = (iSharp < 0 ? line : line.substr(0, iSharp)).trim();
            if (lineTrimmed.length !== 0) {
                queries.push(lineTrimmed);
            }
        }
        return queries;
    }
}
// 考虑到这是潜在的收费点，默认关闭入口脚本的优化功能
const OPTIMIZE_ENTRY_SOURCE_COMPILATION = false;
class PackTarget {
    constructor(options) {
        this._name = options.name;
        this._modLo = options.modLo;
        this._quickPack = options.quickPack;
        this._quickPackLoaderContext = options.quickPackLoaderContext;
        this._sourceMaps = options.sourceMaps;
        this._logger = options.logger;
        this._respectToFeatureSetting = options.engineIndexModule.respectToFeatureSetting;
        this._tentativePrerequisiteImportsMod = options.tentativePrerequisiteImportsMod;
        this._userImportMap = options.userImportMap;
        const modLo = this._modLo;
        this._entryMod = modLo.addMemoryModule(prerequisite_imports_1.prerequisiteImportsModURL, (this._tentativePrerequisiteImportsMod ? prerequisite_imports_1.makeTentativePrerequisiteImports : prerequisite_imports_1.makePrerequisiteImportsMod)([]));
        this._entryModSource = this._entryMod.source;
        this._engineIndexMod = modLo.addMemoryModule(engineIndexModURL, options.engineIndexModule.source);
        // In constructor, there's no build in progress, so we can safely call setAssetDatabaseDomains
        // without waiting. We use a synchronous initialization method.
        this._setAssetDatabaseDomainsSync([]);
    }
    get quickPackLoaderContext() {
        return this._quickPackLoaderContext;
    }
    get ready() {
        return this._ready;
    }
    get respectToEngineFeatureSetting() {
        return this._respectToFeatureSetting;
    }
    updateDbInfos(dbInfos) {
        this._dbInfos = dbInfos;
    }
    async build() {
        // 如果正在构建，返回同一个 Promise，避免并发执行
        if (this._buildPromise) {
            this._logger.debug(`Target(${this._name}) build already in progress, waiting for existing build...`);
            return this._buildPromise;
        }
        // 开始新的构建
        this._buildStarted = true;
        const targetName = this._name;
        // 创建构建 Promise
        this._buildPromise = this._executeBuild(targetName);
        try {
            const result = await this._buildPromise;
            return result;
        }
        finally {
            // 构建完成后清除 Promise，允许下次构建
            this._buildPromise = null;
        }
    }
    async _executeBuild(targetName) {
        // 发送开始编译消息
        event_emitter_1.eventEmitter.emit('pack-build-start', targetName);
        this._logger.debug(`Target(${targetName}) build started.`);
        let buildResult = {};
        const t1 = perf_hooks_1.performance.now();
        try {
            buildResult = await this._build();
        }
        catch (err) {
            this._logger.error(`${err}, stack: ${err.stack}`);
            buildResult.err = err;
        }
        finally {
            this._firstBuild = false;
            const t2 = perf_hooks_1.performance.now();
            this._logger.debug(`Target(${targetName}) ends with cost ${t2 - t1}ms.`);
            this._ready = true;
            // 发送编译完成消息
            event_emitter_1.eventEmitter.emit('pack-build-end', targetName);
            this._buildStarted = false;
        }
        return buildResult;
    }
    deleteCacheFile(filePath) {
        const mods = this._prerequisiteAssetMods;
        if (filePath && mods.size) {
            mods.delete(filePath);
        }
    }
    async _build() {
        const prerequisiteAssetMods = await this._getPrerequisiteAssetModsWithFilter();
        const buildEntries = [
            engineIndexModURL,
            prerequisite_imports_1.prerequisiteImportsModURL,
            ...prerequisiteAssetMods,
        ];
        const cleanResolution = this._cleanResolutionNextTime;
        if (cleanResolution) {
            this._cleanResolutionNextTime = false;
        }
        if (cleanResolution) {
            console.debug('This build will perform a clean module resolution.');
        }
        let buildResult = {};
        await wrapToSetImmediateQueue(this, async () => {
            buildResult = await this._quickPack.build(buildEntries, {
                retryResolutionOnUnchangedModule: this._firstBuild,
                cleanResolution: cleanResolution,
            });
        });
        return buildResult;
    }
    async clearCache() {
        this._quickPack.clear();
        this._firstBuild = true;
    }
    async applyAssetChanges(changes) {
        // 如果正在构建，等待构建完成
        if (this._buildPromise) {
            this._logger.debug(`Target(${this._name}) build in progress, waiting before applying asset changes...`);
            await this._buildPromise;
        }
        this._ensureIdle();
        for (const change of changes) {
            const uuid = change.uuid;
            // Note: "modified" directive is decomposed as "remove" and "add".
            if (change.type === asset_1.AssetActionEnum.change ||
                change.type === asset_1.AssetActionEnum.delete) {
                const oldURL = this._uuidURLMap.get(uuid);
                if (!oldURL) {
                    // As of now, we receive an asset modifying or changing directive
                    // but the asset was not processed by us before.
                    // This however can only happen when:
                    // - the asset is removed, and it's an plugin script;
                    // - the asset is modified from plugin script to non-plugin-script.
                    // Otherwise, something went wrong.
                    // But we could not distinguish the second reason from
                    // "received an error asset change directive"
                    // since we don't know the asset's previous status. So we choose to skip this check.
                    // this._logger.warn(`Unexpected: ${uuid} is not in registry.`);
                }
                else {
                    this._uuidURLMap.delete(uuid);
                    this._modLo.unsetUUID(oldURL);
                    const deleted = this._prerequisiteAssetMods.delete(oldURL);
                    if (!deleted) {
                        this._logger.warn(`Unexpected: ${oldURL} is not in registry.`);
                    }
                }
            }
            if (change.type === asset_1.AssetActionEnum.change ||
                change.type === asset_1.AssetActionEnum.add) {
                if (change.isPluginScript) {
                    continue;
                }
                const { href: url } = change.url;
                this._uuidURLMap.set(uuid, url);
                this._modLo.setUUID(url, uuid);
                this._prerequisiteAssetMods.add(url);
            }
        }
        // Update the import main module
        const prerequisiteImports = await this._getPrerequisiteAssetModsWithFilter();
        const source = (this._tentativePrerequisiteImportsMod ? prerequisite_imports_1.makeTentativePrerequisiteImports : prerequisite_imports_1.makePrerequisiteImportsMod)(prerequisiteImports);
        console.time('update entry mod');
        if (OPTIMIZE_ENTRY_SOURCE_COMPILATION) {
            // 注意：.source 是一个 setter，其内部会更新 timestamp，导致每次都重新编译入口文件，如果项目比较大，入口文件的编译会非常耗时。
            // 这里优化，只有在有差异的情况下才去更新 source
            if (this._entryModSource.length !== source.length || this._entryModSource !== source) {
                this._entryModSource = this._entryMod.source = source;
            }
        }
        else {
            // 旧的逻辑是每次任意脚本变化，都重新设置入口 source，对大项目影响比较大
            this._entryModSource = this._entryMod.source = source;
        }
        console.timeEnd('update entry mod');
    }
    async setEngineIndexModuleSource(source) {
        // 如果正在构建，等待构建完成
        if (this._buildPromise) {
            this._logger.debug(`Target(${this._name}) build in progress, waiting before setting engine index module source...`);
            await this._buildPromise;
        }
        this._ensureIdle();
        this._engineIndexMod.source = source;
    }
    async setAssetDatabaseDomains(assetDatabaseDomains) {
        // 如果正在构建，等待构建完成
        if (this._buildPromise) {
            this._logger.debug(`Target(${this._name}) build in progress, waiting before setting asset database domains...`);
            await this._buildPromise;
        }
        this._ensureIdle();
        this._setAssetDatabaseDomainsSync(assetDatabaseDomains);
    }
    _setAssetDatabaseDomainsSync(assetDatabaseDomains) {
        const { _userImportMap: userImportMap } = this;
        const importMap = {};
        const importMapURL = userImportMap ? userImportMap.url : new url_1.URL('foo:/bar');
        // Integrates builtin mappings, since all of builtin mappings are absolute, we do not need parse.
        importMap.imports = {};
        importMap.imports['cc'] = engineIndexModURL;
        const assetPrefixes = [];
        for (const assetDatabaseDomain of assetDatabaseDomains) {
            const assetDirURL = (0, url_1.pathToFileURL)(path_1.default.join(assetDatabaseDomain.physical, path_1.default.join(path_1.default.sep))).href;
            importMap.imports[assetDatabaseDomain.root.href] = assetDirURL;
            assetPrefixes.push(assetDirURL);
        }
        if (userImportMap) {
            if (userImportMap.json.imports) {
                importMap.imports = {
                    ...importMap.imports,
                    ...userImportMap.json.imports,
                };
            }
            if (userImportMap.json.scopes) {
                for (const [scopeRep, specifierMap] of Object.entries(userImportMap.json.scopes)) {
                    const scopes = importMap.scopes ??= {};
                    scopes[scopeRep] = {
                        ...(scopes[scopeRep] ?? {}),
                        ...specifierMap,
                    };
                }
            }
        }
        this._logger.debug(`Our import map(${importMapURL}): ${JSON.stringify(importMap, undefined, 2)}`);
        this._modLo.setImportMap(importMap, importMapURL);
        this._modLo.setAssetPrefixes(assetPrefixes);
        this._cleanResolutionNextTime = true;
    }
    _dbInfos = [];
    _buildStarted = false;
    _buildPromise = null;
    _ready = false;
    _name;
    _engineIndexMod;
    _entryMod;
    _entryModSource = '';
    _modLo;
    _sourceMaps;
    _quickPack;
    _quickPackLoaderContext;
    _prerequisiteAssetMods = new Set();
    _uuidURLMap = new Map();
    _logger;
    _firstBuild = true;
    _cleanResolutionNextTime = true;
    _respectToFeatureSetting;
    _tentativePrerequisiteImportsMod;
    _userImportMap;
    async _getPrerequisiteAssetModsWithFilter() {
        let prerequisiteAssetMods = Array.from(this._prerequisiteAssetMods).sort();
        if (useEditorFolderFeature && this._name !== 'editor') {
            // preview 编译需要剔除 Editor 目录下的脚本
            const editorPatterns = await getEditorPatterns(this._dbInfos);
            prerequisiteAssetMods = Array.from(prerequisiteAssetMods).filter(mods => {
                const filePath = mods.startsWith('file:') ? (0, url_1.fileURLToPath)(mods) : mods;
                return !editorPatterns.some(pattern => (0, minimatch_1.default)(filePath, pattern));
            });
        }
        return prerequisiteAssetMods;
    }
    _ensureIdle() {
        (0, asserts_1.asserts)(!this._buildStarted, 'Build is in progress, but a status change request is filed');
    }
}
function matchObject(lhs, rhs) {
    return matchLhs(lhs, rhs);
    function matchLhs(lhs, rhs) {
        if (Array.isArray(lhs)) {
            return Array.isArray(rhs) && lhs.length === rhs.length &&
                lhs.every((v, i) => matchLhs(v, rhs[i]));
        }
        else if (typeof lhs === 'object' && lhs !== null) {
            return typeof rhs === 'object'
                && rhs !== null
                && Object.keys(lhs).every((key) => matchLhs(lhs[key], rhs[key]));
        }
        else if (lhs === null) {
            return rhs === null;
        }
        else {
            return lhs === rhs;
        }
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5kZXguanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi9zcmMvY29yZS9zY3JpcHRpbmcvcGFja2VyLWRyaXZlci9pbmRleC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7QUFDQSxnREFBc0I7QUFDdEIsd0RBQTBCO0FBQzFCLDZCQUF3RDtBQUN4RCwyQ0FBeUM7QUFDekMsaUVBQWlJO0FBQ2pJLDZEQUE0RTtBQUM1RSw0Q0FBNEM7QUFDNUMsOENBQTJDO0FBQzNDLDJFQUFvRztBQUVwRyxxRkFBaUY7QUFFakYseUVBS3NEO0FBQ3RELHlEQUEwSTtBQUMxSSxzREFBNkQ7QUFDN0QscUNBQThDO0FBQzlDLDBEQUE2RDtBQUM3RCxnREFBa0Q7QUFDbEQsa0RBQTBCO0FBQzFCLDBEQUFrQztBQUNsQywyQkFBZ0M7QUFDaEMsOENBQThDO0FBQzlDLDhEQUFrRTtBQUNsRSxrREFBMEQ7QUFDMUQsb0RBQWdEO0FBRWhELGdEQUF3QjtBQUV4QixNQUFNLE9BQU8sR0FBRyxJQUFJLENBQUM7QUFFckIsTUFBTSx1QkFBdUIsR0FBRyx3QkFBd0IsQ0FBQztBQUV6RCxNQUFNLHNCQUFzQixHQUFHLEtBQUssQ0FBQyxDQUFDLG1DQUFtQztBQUV6RSxTQUFTLGlCQUFpQixDQUFDLE9BQWlCO0lBQ3hDLE1BQU0sY0FBYyxHQUFHLEVBQUUsQ0FBQztJQUMxQixLQUFLLE1BQU0sSUFBSSxJQUFJLE9BQU8sRUFBRSxDQUFDO1FBQ3pCLE1BQU0sZUFBZSxHQUFHLGNBQUUsQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLE1BQU0sRUFBRSxJQUFJLEVBQUUsUUFBUSxFQUFFLE1BQU0sQ0FBQyxDQUFDO1FBQ3JFLGNBQWMsQ0FBQyxJQUFJLENBQUMsZUFBZSxDQUFDLENBQUM7SUFDekMsQ0FBQztJQUNELE9BQU8sY0FBYyxDQUFDO0FBQzFCLENBQUM7QUFFRCxTQUFTLGVBQWUsQ0FBQyxZQUEwQjtJQUMvQyxPQUFPLE1BQU0sQ0FBQyxJQUFJLENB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QUcsQ0FBQztRQUN2QixDQUFDO0lBQ0wsQ0FBQztBQUNMLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyJcbmltcG9ydCBwcyBmcm9tICdwYXRoJztcbmltcG9ydCBmcyBmcm9tICdmcy1leHRyYSc7XG5pbXBvcnQgeyBmaWxlVVJMVG9QYXRoLCBwYXRoVG9GaWxlVVJMLCBVUkwgfSBmcm9tICd1cmwnO1xuaW1wb3J0IHsgcGVyZm9ybWFuY2UgfSBmcm9tICdwZXJmX2hvb2tzJztcbmltcG9ydCB7IG1ha2VQcmVyZXF1aXNpdGVJbXBvcnRzTW9kLCBtYWtlVGVudGF0aXZlUHJlcmVxdWlzaXRlSW1wb3J0cywgcHJlcmVxdWlzaXRlSW1wb3J0c01vZFVSTCB9IGZyb20gJy4vcHJlcmVxdWlzaXRlLWltcG9ydHMnO1xuaW1wb3J0IHsgZWRpdG9yQnJvd3NlcnNsaXN0UXVlcnkgfSBmcm9tICdAY29jb3MvbGliLXByb2dyYW1taW5nL2Rpc3QvdXRpbHMnO1xuaW1wb3J0IHsgU3RhdHNRdWVyeSB9IGZyb20gJ0Bjb2Nvcy9jY2J1aWxkJztcbmltcG9ydCB7IGFzc2VydHMgfSBmcm9tICcuLi91dGlscy9hc3NlcnRzJztcbmltcG9ydCB7IHF1ZXJ5U2hhcmVkU2V0dGluZ3MsIHNjcmlwdENvbmZpZywgU2hhcmVkU2V0dGluZ3MgfSBmcm9tICcuLi9zaGFyZWQvcXVlcnktc2hhcmVkLXNldHRpbmdzJztcbmltcG9ydCB7IExvZ2dlciB9IGZyb20gJ0Bjb2Nvcy9jcmVhdG9yLXByb2dyYW1taW5nLWNvbW1vbi9saWIvbG9nZ2VyJztcbmltcG9ydCB7IFF1aWNrUGFjayB9IGZyb20gJ0Bjb2Nvcy9jcmVhdG9yLXByb2dyYW1taW5nLXF1aWNrLXBhY2svbGliL3F1aWNrLXBhY2snO1xuaW1wb3J0IHsgUXVpY2tQYWNrTG9hZGVyQ29udGV4dCB9IGZyb20gJ0Bjb2Nvcy9jcmVhdG9yLXByb2dyYW1taW5nLXF1aWNrLXBhY2svbGliL2xvYWRlcic7XG5pbXBvcnQge1xuICAgIE1vZExvLFxuICAgIE1lbW9yeU1vZHVsZSxcbiAgICBNb2RMb09wdGlvbnMsXG4gICAgSW1wb3J0TWFwLFxufSBmcm9tICdAY29jb3MvY3JlYXRvci1wcm9ncmFtbWluZy1tb2QtbG8vbGliL21vZC1sbyc7XG5pbXBvcnQgeyBBc3NldENoYW5nZSwgQXNzZXRDaGFuZ2VJbmZvLCBBc3NldERhdGFiYXNlRG9tYWluLCBBc3NldERiSW50ZXJvcCwgREJDaGFuZ2VUeXBlLCBNb2RpZmllZEFzc2V0Q2hhbmdlIH0gZnJvbSAnLi9hc3NldC1kYi1pbnRlcm9wJztcbmltcG9ydCB7IEFzc2V0QWN0aW9uRW51bSB9IGZyb20gJ0Bjb2Nvcy9hc3NldC1kYi9saWJzL2Fzc2V0JztcbmltcG9ydCB7IFBhY2tlckRyaXZlckxvZ2dlciB9IGZyb20gJy4vbG9nZ2VyJztcbmltcG9ydCB7IExhbmd1YWdlU2VydmljZUFkYXB0ZXIgfSBmcm9tICcuLi9sYW5ndWFnZS1zZXJ2aWNlJztcbmltcG9ydCB7IEFzeW5jRGVsZWdhdGUgfSBmcm9tICcuLi91dGlscy9kZWxlZ2F0ZSc7XG5pbXBvcnQgSlNPTjUgZnJvbSAnanNvbjUnO1xuaW1wb3J0IG1pbmltYXRjaCBmcm9tICdtaW5pbWF0Y2gnO1xuaW1wb3J0IHsgZXhpc3RzU3luYyB9IGZyb20gJ2ZzJztcbmltcG9ydCB7IHVybDJwYXRoIH0gZnJvbSAnLi4vLi4vYXNzZXRzL3V0aWxzJztcbmltcG9ydCB7IGNvbXByZXNzVXVpZCB9IGZyb20gJy4uLy4uL2J1aWxkZXIvd29ya2VyL2J1aWxkZXIvdXRpbHMnO1xuaW1wb3J0IHsgVHlwZVNjcmlwdENvbmZpZ0J1aWxkZXIgfSBmcm9tICcuLi9pbnRlbGxpZ2VuY2UnO1xuaW1wb3J0IHsgZXZlbnRFbWl0dGVyIH0gZnJvbSAnLi4vZXZlbnQtZW1pdHRlcic7XG5pbXBvcnQgeyBEQkluZm8gfSBmcm9tICcuLi9AdHlwZXMvY29uZmlnLWV4cG9ydCc7XG5pbXBvcnQgcGF0aCBmcm9tICdwYXRoJztcblxuY29uc3QgVkVSU0lPTiA9ICcyMCc7XG5cbmNvbnN0IGZlYXR1cmVVbml0TW9kdWxlUHJlZml4ID0gJ2NjZTovaW50ZXJuYWwveC9jYy1mdS8nO1xuXG5jb25zdCB1c2VFZGl0b3JGb2xkZXJGZWF0dXJlID0gZmFsc2U7IC8vIFRPRE86IOS5i+WQjuato+W8j+aOpeWFpee8lui+keWZqCBFZGl0b3Ig55uu5b2V5ZCO56e76Zmk6L+Z5Liq5byA5YWzXG5cbmZ1bmN0aW9uIGdldEVkaXRvclBhdHRlcm5zKGRiSW5mb3M6IERCSW5mb1tdKSB7XG4gICAgY29uc3QgZWRpdG9yUGF0dGVybnMgPSBbXTtcbiAgICBmb3IgKGNvbnN0IGluZm8gb2YgZGJJbmZvcykge1xuICAgICAgICBjb25zdCBkYkVkaXRvclBhdHRlcm4gPSBwcy5qb2luKGluZm8udGFyZ2V0LCAnKionLCAnZWRpdG9yJywgJyoqLyonKTtcbiAgICAgICAgZWRpdG9yUGF0dGVybnMucHVzaChkYkVkaXRvclBhdHRlcm4pO1xuICAgIH1cbiAgICByZXR1cm4gZWRpdG9yUGF0dGVybnM7XG59XG5cbmZ1bmN0aW9uIGdldENDRU1vZHVsZUlEcyhjY2VNb2R1bGVNYXA6IENDRU1vZHVsZU1hcCkge1xuICAgIHJldHVybiBPYmplY3Qua2V5cyhjY2VNb2R1bGVNYXApLmZpbHRlcihpZCA9PiBpZCAhPT0gJ21hcExvY2F0aW9uJyk7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIHdyYXBUb1NldEltbWVkaWF0ZVF1ZXVlPFRhcmdldCwgQXJncyBleHRlbmRzIGFueVtdLCBSZXN1bHQ+KHRoaXo6IFRhcmdldCwgZm46ICguLi5hcmdzOiBBcmdzKSA9PiBSZXN1bHQsIC4uLmFyZ3M6IEFyZ3MpOiBQcm9taXNlPFJlc3VsdD4ge1xuICAgIHJldHVybiBuZXcgUHJvbWlzZTxSZXN1bHQ+KChyZXNvbHZlLCByZWplY3QpID0+IHtcbiAgICAgICAgLy8g5rOo5oSP77yaRWRpdG9yLk1lc3NhZ2UuYnJvYWRjYXN0IOWGhemDqOS8muS9v+eUqCBzZXRJbW1lZGlhdGUg5bu25pe25bm/5pKt5LqL5Lu244CCXG4gICAgICAgIC8vIOWmguaenOWcqCBicm9hZGNhc3Qg5LmL5ZCO6LCD55So5LqG5q+U6L6D6ICX5pe255qE5pON5L2c77yM6YKj5LmI5raI5oGv5Lya5Zyo6ICX5pe25pON5L2c5ZCO5omN6KKr5pS25Yiw44CCXG4gICAgICAgIC8vIOWboOatpOi/memHjOS9v+eUqCBzZXRJbW1lZGlhdGUg5p2l6L2s5o2i5ZCM5q2l5Ye95pWw5Li65byC5q2l77yM5L+d6K+B6L2s5o2i55qE5Ye95pWw5ZyoIGJyb2FkY2FzdCDmtojmga/ooqvmlLbliLDlkI7lho3miafooYzjgIJcbiAgICAgICAgc2V0SW1tZWRpYXRlKCgpID0+IHtcbiAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgcmVzb2x2ZShmbi5hcHBseSh0aGl6LCBhcmdzKSk7XG4gICAgICAgICAgICB9IGNhdGNoIChlOiBhbnkpIHtcbiAgICAgICAgICAgICAgICByZWplY3QoZSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuICAgIH0pO1xufVxuXG5pbnRlcmZhY2UgQnVpbGRSZXN1bHQge1xuICAgIGRlcHNHcmFwaD86IFJlY29yZDxzdHJpbmcsIHN0cmluZ1tdPjtcbiAgICBlcnI/OiBudWxsIHwgRXJyb3I7XG59XG5cbmludGVyZmFjZSBDQ0VNb2R1bGVDb25maWcge1xuICAgIGRlc2NyaXB0aW9uOiBzdHJpbmc7XG4gICAgbWFpbjogc3RyaW5nO1xuICAgIHR5cGVzOiBzdHJpbmc7XG59XG5cbnR5cGUgQ0NFTW9kdWxlTWFwID0ge1xuICAgIFttb2R1bGVOYW1lOiBzdHJpbmddOiBDQ0VNb2R1bGVDb25maWc7XG59ICYge1xuICAgIG1hcExvY2F0aW9uOiBzdHJpbmc7XG59O1xuXG4vKipcbiAqIFBhY2tlciDpqbHliqjlmajjgIJcbiAqIC0g5bqV5bGC55SoIFF1aWNrUGFjayDlv6vpgJ/miZPljIXmqKHlnZfnm7jlhbPnmoTotYTmupDjgIJcbiAqIC0g55uR5ZCs5raJ5Y+K5Yiw55qE5omA5pyJ5qih5Z2X5Y+Y5Yqo5bm26YeN6L+b6KGM5omT5YyF77yM5YyF5ous77yaXG4gKiAgIC0gYXNzZXQtZGIg5Luj56CB55u45YWz6LWE5rqQ55qE5Y+Y5Yqo44CCXG4gKiAgIC0g5byV5pOO6K6+572u5Y+Y5Yqo44CCXG4gKiAtIOS6p+WHuuaYr+WPr+S7pei/m+ihjOWKoOi9veeahOaooeWdl+i1hOa6kO+8jOWMheaLrOaooeWdl+OAgVNvdXJjZSBtYXDnrYnvvJvpnIDopoHkvb/nlKggUXVpY2tQYWNrTG9hZGVyIOWvuei/meS6m+aooeWdl+i1hOa6kOi/m+ihjOWKoOi9veWSjOiuv+mXruOAglxuICovXG5leHBvcnQgY2xhc3MgUGFja2VyRHJpdmVyIHtcbiAgICBwdWJsaWMgbGFuZ3VhZ2VTZXJ2aWNlOiBMYW5ndWFnZVNlcnZpY2VBZGFwdGVyIHwgbnVsbCA9IG51bGw7XG4gICAgcHJpdmF0ZSBzdGF0aWMgX2luc3RhbmNlOiBQYWNrZXJEcml2ZXIgfCBudWxsID0gbnVsbDtcblxuICAgIHB1YmxpYyBzdGF0aWMgZ2V0SW5zdGFuY2UoKTogUGFja2VyRHJpdmVyIHtcbiAgICAgICAgYXNzZXJ0cyhQYWNrZXJEcml2ZXIuX2luc3RhbmNlLCAnUGFja2VyRHJpdmVyIGlzIG5vdCBjcmVhdGVkIHlldC4gUGxlYXNlIGNhbGwgUGFja2VyRHJpdmVyLmNyZWF0ZSBmaXJzdC4nKTtcbiAgICAgICAgcmV0dXJuIFBhY2tlckRyaXZlci5faW5zdGFuY2U7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5Yib5bu6IFBhY2tlciDpqbHliqjlmajjgIJcbiAgICAgKi9cbiAgICBwdWJsaWMgc3RhdGljIGFzeW5jIGNyZWF0ZShwcm9qZWN0UGF0aDogc3RyaW5nLCBlbmdpbmVUc1BhdGg6IHN0cmluZykge1xuICAgICAgICBhd2FpdCBzY3JpcHRDb25maWcuaW5pdCgpO1xuICAgICAgICBjb25zdCB0c0J1aWxkZXIgPSBuZXcgVHlwZVNjcmlwdENvbmZpZ0J1aWxkZXIocHJvamVjdFBhdGgsIGVuZ2luZVRzUGF0aCk7XG4gICAgICAgIFBhY2tlckRyaXZlci5fY2NlTW9kdWxlTWFwID0gUGFja2VyRHJpdmVyLnF1ZXJ5Q0NFTW9kdWxlTWFwKCk7XG4gICAgICAgIGNvbnN0IGJhc2VXb3Jrc3BhY2UgPSBwcy5qb2luKHRzQnVpbGRlci5nZXRUZW1wUGF0aCgpLCAncHJvZ3JhbW1pbmcnLCAncGFja2VyLWRyaXZlcicpO1xuICAgICAgICBjb25zdCB2ZXJzaW9uRmlsZSA9IHBzLmpvaW4oYmFzZVdvcmtzcGFjZSwgJ1ZFUlNJT04nKTtcbiAgICAgICAgY29uc3QgdGFyZ2V0V29ya3NwYWNlQmFzZSA9IHBzLmpvaW4oYmFzZVdvcmtzcGFjZSwgJ3RhcmdldHMnKTtcbiAgICAgICAgY29uc3QgZGVidWdMb2dGaWxlID0gcHMuam9pbihiYXNlV29ya3NwYWNlLCAnbG9ncycsICdkZWJ1Zy5sb2cnKTtcblxuICAgICAgICBjb25zdCB0YXJnZXRzOiBQYWNrZXJEcml2ZXJbJ190YXJnZXRzJ10gPSB7fTtcblxuICAgICAgICBjb25zdCB2ZXJib3NlID0gdHJ1ZTtcbiAgICAgICAgaWYgKGF3YWl0IGZzLnBhdGhFeGlzdHMoZGVidWdMb2dGaWxlKSkge1xuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBhd2FpdCBmcy51bmxpbmsoZGVidWdMb2dGaWxlKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUud2FybihgRmFpbGVkIHRvIHJlc2V0IGxvZyBmaWxlOiAke2RlYnVnTG9nRmlsZX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IGxvZ2dlciA9IG5ldyBQYWNrZXJEcml2ZXJMb2dnZXIoZGVidWdMb2dGaWxlKTtcblxuICAgICAgICBsb2dnZXIuZGVidWcobmV3IERhdGUoKS50b0xvY2FsZVN0cmluZygpKTtcbiAgICAgICAgbG9nZ2VyLmRlYnVnKGBQcm9qZWN0OiAke3Byb2plY3RQYXRofWApO1xuICAgICAgICBsb2dnZXIuZGVidWcoYFRhcmdldHM6ICR7T2JqZWN0LmtleXMocHJlZGVmaW5lZFRhcmdldHMpfWApO1xuXG4gICAgICAgIGNvbnN0IGluY3JlbWVudGFsUmVjb3JkID0gYXdhaXQgUGFja2VyRHJpdmVyLl9jcmVhdGVJbmNyZW1lbnRhbFJlY29yZChsb2dnZXIpO1xuXG4gICAgICAgIGF3YWl0IFBhY2tlckRyaXZlci5fdmFsaWRhdGVJbmNyZW1lbnRhbFJlY29yZChcbiAgICAgICAgICAgIGluY3JlbWVudGFsUmVjb3JkLFxuICAgICAgICAgICAgdmVyc2lvbkZpbGUsXG4gICAgICAgICAgICB0YXJnZXRXb3Jrc3BhY2VCYXNlLFxuICAgICAgICAgICAgbG9nZ2VyLFxuICAgICAgICApO1xuXG4gICAgICAgIGNvbnN0IGxvYWRNYXBwaW5nczogUmVjb3JkPHN0cmluZywgc3RyaW5nPiA9IHtcbiAgICAgICAgICAgICdjY2U6L2ludGVybmFsL2NvZGUtcXVhbGl0eS8nOiBwYXRoVG9GaWxlVVJMKFxuICAgICAgICAgICAgICAgIHBzLmpvaW4oX19kaXJuYW1lLCAnLi4vLi4nLCAnLi4nLCAnLi4nLCAnc3RhdGljJywgJ3NjcmlwdGluZycsICdidWlsdGluLW1vZHMnLCAnY29kZS1xdWFsaXR5JywgJy8nKSkuaHJlZixcbiAgICAgICAgfTtcblxuICAgICAgICBjb25zdCBzdGF0c1F1ZXJ5ID0gYXdhaXQgU3RhdHNRdWVyeS5jcmVhdGUoZW5naW5lVHNQYXRoKTtcblxuICAgICAgICBjb25zdCBlbXB0eUVuZ2luZUluZGV4TW9kdWxlU291cmNlID0gc3RhdHNRdWVyeS5ldmFsdWF0ZUluZGV4TW9kdWxlU291cmNlKFtdKTtcblxuICAgICAgICBjb25zdCBjck9wdGlvbnM6IE1vZExvT3B0aW9uc1snY3InXSA9IHtcbiAgICAgICAgICAgIG1vZHVsZVJlcXVlc3RGaWx0ZXI6IFsvXmNjXFwuPy4qJC9nXSxcbiAgICAgICAgICAgIHJlcG9ydGVyOiB7XG4gICAgICAgICAgICAgICAgbW9kdWxlTmFtZTogJ2NjZTovaW50ZXJuYWwvY29kZS1xdWFsaXR5L2NyLm1qcycsXG4gICAgICAgICAgICAgICAgZnVuY3Rpb25OYW1lOiAncmVwb3J0JyxcbiAgICAgICAgICAgIH0sXG4gICAgICAgIH07XG5cbiAgICAgICAgZm9yIChjb25zdCBbdGFyZ2V0SWQsIHRhcmdldF0gb2YgT2JqZWN0LmVudHJpZXMocHJlZGVmaW5lZFRhcmdldHMpKSB7XG4gICAgICAgICAgICBsb2dnZXIuZGVidWcoYEluaXRpYWxpemluZyB0YXJnZXQgWyR7dGFyZ2V0Lm5hbWV9XWApO1xuXG4gICAgICAgICAgICBjb25zdCBtb2RMb0V4dGVybmFsczogc3RyaW5nW10gPSBbXG4gICAgICAgICAgICAgICAgJ2NjL2VudicsXG4gICAgICAgICAgICAgICAgJ2NjL3VzZXJsYW5kL21hY3JvJyxcbiAgICAgICAgICAgICAgICAuLi5nZXRDQ0VNb2R1bGVJRHMoUGFja2VyRHJpdmVyLl9jY2VNb2R1bGVNYXApLCAvLyDorr7nva7nvJbovpHlmajlr7zlh7rnmoTmqKHlnZfkuLrlpJbpg6jmqKHlnZdcbiAgICAgICAgICAgIF07XG5cbiAgICAgICAgICAgIG1vZExvRXh0ZXJuYWxzLnB1c2goLi4uc3RhdHNRdWVyeS5nZXRGZWF0dXJlVW5pdHMoKS5tYXAoXG4gICAgICAgICAgICAgICAgKGZlYXR1cmVVbml0KSA9PiBgJHtmZWF0dXJlVW5pdE1vZHVsZVByZWZpeH0ke2ZlYXR1cmVVbml0fWApKTtcblxuICAgICAgICAgICAgbGV0IGJyb3dzZXJzTGlzdFRhcmdldHMgPSB0YXJnZXQuYnJvd3NlcnNMaXN0VGFyZ2V0cztcbiAgICAgICAgICAgIGlmICh0YXJnZXRJZCA9PT0gJ3ByZXZpZXcnICYmIGluY3JlbWVudGFsUmVjb3JkLmNvbmZpZy5wcmV2aWV3VGFyZ2V0KSB7XG4gICAgICAgICAgICAgICAgYnJvd3NlcnNMaXN0VGFyZ2V0cyA9IGluY3JlbWVudGFsUmVjb3JkLmNvbmZpZy5wcmV2aWV3VGFyZ2V0O1xuICAgICAgICAgICAgICAgIGxvZ2dlci5kZWJ1ZyhgVXNlIHNwZWNpZmllZCBwcmV2aWV3IGJyb3dzZXJzbGlzdCB0YXJnZXQ6ICR7YnJvd3NlcnNMaXN0VGFyZ2V0c31gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGNvbnN0IG1vZExvID0gbmV3IE1vZExvKHtcbiAgICAgICAgICAgICAgICB0YXJnZXRzOiBicm93c2Vyc0xpc3RUYXJnZXRzLFxuICAgICAgICAgICAgICAgIGxvb3NlOiBpbmNyZW1lbnRhbFJlY29yZC5jb25maWcubG9vc2UsXG4gICAgICAgICAgICAgICAgZ3Vlc3NDb21tb25Kc0V4cG9ydHM6IGluY3JlbWVudGFsUmVjb3JkLmNvbmZpZy5ndWVzc0NvbW1vbkpzRXhwb3J0cyxcbiAgICAgICAgICAgICAgICB1c2VEZWZpbmVGb3JDbGFzc0ZpZWxkczogaW5jcmVtZW50YWxSZWNvcmQuY29uZmlnLnVzZURlZmluZUZvckNsYXNzRmllbGRzLFxuICAgICAgICAgICAgICAgIGFsbG93RGVjbGFyZUZpZWxkczogaW5jcmVtZW50YWxSZWNvcmQuY29uZmlnLmFsbG93RGVjbGFyZUZpZWxkcyxcbiAgICAgICAgICAgICAgICBjcjogY3JPcHRpb25zLFxuICAgICAgICAgICAgICAgIF9jb21wcmVzc1VVSUQodXVpZDogc3RyaW5nKSB7XG4gICAgICAgICAgICAgICAgICAgIHJldHVybiBjb21wcmVzc1V1aWQodXVpZCwgZmFsc2UpO1xuICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICAgICAgbG9nZ2VyLFxuICAgICAgICAgICAgICAgIGNoZWNrT2Jzb2xldGU6IHRydWUsXG4gICAgICAgICAgICAgICAgaW1wb3J0UmVzdHJpY3Rpb25zOiBQYWNrZXJEcml2ZXIuX2ltcG9ydFJlc3RyaWN0aW9ucyxcbiAgICAgICAgICAgICAgICBwcmVzZXJ2ZVN5bWxpbmtzOiBpbmNyZW1lbnRhbFJlY29yZC5jb25maWcucHJlc2VydmVTeW1saW5rcyxcbiAgICAgICAgICAgIH0pO1xuXG4gICAgICAgICAgICBtb2RMby5zZXRFeHRyYUV4cG9ydHNDb25kaXRpb25zKGluY3JlbWVudGFsUmVjb3JkLmNvbmZpZy5leHBvcnRzQ29uZGl0aW9ucyk7XG4gICAgICAgICAgICBtb2RMby5zZXRFeHRlcm5hbHMobW9kTG9FeHRlcm5hbHMpO1xuICAgICAgICAgICAgbW9kTG8uc2V0TG9hZE1hcHBpbmdzKGxvYWRNYXBwaW5ncyk7XG5cbiAgICAgICAgICAgIGNvbnN0IHRhcmdldFdvcmtzcGFjZSA9IHBzLmpvaW4odGFyZ2V0V29ya3NwYWNlQmFzZSwgdGFyZ2V0SWQpO1xuICAgICAgICAgICAgY29uc3QgcXVpY2tQYWNrID0gbmV3IFF1aWNrUGFjayh7XG4gICAgICAgICAgICAgICAgbW9kTG8sXG4gICAgICAgICAgICAgICAgb3JpZ2luOiBwcm9qZWN0UGF0aCxcbiAgICAgICAgICAgICAgICB3b3Jrc3BhY2U6IHRhcmdldFdvcmtzcGFjZSxcbiAgICAgICAgICAgICAgICBsb2dnZXIsXG4gICAgICAgICAgICAgICAgdmVyYm9zZSxcbiAgICAgICAgICAgIH0pO1xuXG4gICAgICAgICAgICBsb2dnZXIuZGVidWcoJ0xvYWRpbmcgY2FjaGUnKTtcbiAgICAgICAgICAgIGNvbnN0IHQxID0gcGVyZm9ybWFuY2Uubm93KCk7XG4gICAgICAgICAgICBhd2FpdCBxdWlja1BhY2subG9hZENhY2hlKCk7XG4gICAgICAgICAgICBjb25zdCB0MiA9IHBlcmZvcm1hbmNlLm5vdygpO1xuICAgICAgICAgICAgbG9nZ2VyLmRlYnVnKGBMb2FkaW5nIGNhY2hlIGNvc3RzICR7dDIgLSB0MX1tcy5gKTtcblxuICAgICAgICAgICAgbGV0IGVuZ2luZUluZGV4TW9kdWxlOlxuICAgICAgICAgICAgICAgIENvbnN0cnVjdG9yUGFyYW1ldGVyczx0eXBlb2YgUGFja1RhcmdldD5bMF1bJ2VuZ2luZUluZGV4TW9kdWxlJ107XG4gICAgICAgICAgICBpZiAodGFyZ2V0LmlzRWRpdG9yKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgZmVhdHVyZXMgPSBhd2FpdCBQYWNrZXJEcml2ZXIuX2dldEVuZ2luZUZlYXR1cmVzU2hpcHBlZEluRWRpdG9yKHN0YXRzUXVlcnkpO1xuICAgICAgICAgICAgICAgIGxvZ2dlci5kZWJ1ZyhgRW5naW5lIGZlYXR1cmVzIHNoaXBwZWQgaW4gZWRpdG9yOiAke2ZlYXR1cmVzfWApO1xuICAgICAgICAgICAgICAgIGVuZ2luZUluZGV4TW9kdWxlID0ge1xuICAgICAgICAgICAgICAgICAgICBzb3VyY2U6IFBhY2tlckRyaXZlci5fZ2V0RW5naW5lSW5kZXhNb2R1bGVTb3VyY2Uoc3RhdHNRdWVyeSwgZmVhdHVyZXMpLFxuICAgICAgICAgICAgICAgICAgICByZXNwZWN0VG9GZWF0dXJlU2V0dGluZzogZmFsc2UsXG4gICAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgZW5naW5lSW5kZXhNb2R1bGUgPSB7XG4gICAgICAgICAgICAgICAgICAgIHNvdXJjZTogZW1wdHlFbmdpbmVJbmRleE1vZHVsZVNvdXJjZSxcbiAgICAgICAgICAgICAgICAgICAgcmVzcGVjdFRvRmVhdHVyZVNldHRpbmc6IHRydWUsXG4gICAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgY29uc3QgcXVpY2tQYWNrTG9hZGVyQ29udGV4dCA9IHF1aWNrUGFjay5jcmVhdGVMb2FkZXJDb250ZXh0KCk7XG4gICAgICAgICAgICB0YXJnZXRzW3RhcmdldElkXSA9IG5ldyBQYWNrVGFyZ2V0KHtcbiAgICAgICAgICAgICAgICBuYW1lOiB0YXJnZXRJZCxcbiAgICAgICAgICAgICAgICBtb2RMbyxcbiAgICAgICAgICAgICAgICBzb3VyY2VNYXBzOiB0YXJnZXQuc291cmNlTWFwcyxcbiAgICAgICAgICAgICAgICBxdWlja1BhY2ssXG4gICAgICAgICAgICAgICAgcXVpY2tQYWNrTG9hZGVyQ29udGV4dCxcbiAgICAgICAgICAgICAgICBsb2dnZXIsXG4gICAgICAgICAgICAgICAgZW5naW5lSW5kZXhNb2R1bGUsXG4gICAgICAgICAgICAgICAgdGVudGF0aXZlUHJlcmVxdWlzaXRlSW1wb3J0c01vZDogdGFyZ2V0LmlzRWRpdG9yID8/IGZhbHNlLFxuICAgICAgICAgICAgICAgIHVzZXJJbXBvcnRNYXA6IGluY3JlbWVudGFsUmVjb3JkLmNvbmZpZy5pbXBvcnRNYXAgPyB7XG4gICAgICAgICAgICAgICAgICAgIGpzb246IGluY3JlbWVudGFsUmVjb3JkLmNvbmZpZy5pbXBvcnRNYXAuanNvbixcbiAgICAgICAgICAgICAgICAgICAgdXJsOiBuZXcgVVJMKGluY3JlbWVudGFsUmVjb3JkLmNvbmZpZy5pbXBvcnRNYXAudXJsKSxcbiAgICAgICAgICAgICAgICB9IDogdW5kZWZpbmVkLFxuICAgICAgICAgICAgfSk7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBwYWNrZXIgPSBuZXcgUGFja2VyRHJpdmVyKFxuICAgICAgICAgICAgdHNCdWlsZGVyLFxuICAgICAgICAgICAgdGFyZ2V0cyxcbiAgICAgICAgICAgIHN0YXRzUXVlcnksXG4gICAgICAgICAgICBsb2dnZXJcbiAgICAgICAgKTtcbiAgICAgICAgUGFja2VyRHJpdmVyLl9pbnN0YW5jZSA9IHBhY2tlcjtcbiAgICAgICAgcmV0dXJuIHBhY2tlcjtcbiAgICB9XG5cbiAgICBwcml2YXRlIHN0YXRpYyBhc3luYyBfdXBkYXRlSW1wb3J0UmVzdHJpY3Rpb25zKGRiSW5mb3M6IERCSW5mb1tdKSB7XG4gICAgICAgIGlmICghdXNlRWRpdG9yRm9sZGVyRmVhdHVyZSkge1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgcmVzdHJpY3Rpb25zID0gUGFja2VyRHJpdmVyLl9pbXBvcnRSZXN0cmljdGlvbnM7XG4gICAgICAgIHJlc3RyaWN0aW9ucy5sZW5ndGggPSAwO1xuICAgICAgICBjb25zdCBiYW5Tb3VyY2VQYXR0ZXJucyA9IGF3YWl0IGdldEVkaXRvclBhdHRlcm5zKGRiSW5mb3MpO1xuICAgICAgICBiYW5Tb3VyY2VQYXR0ZXJucy5wdXNoKC4uLmdldENDRU1vZHVsZUlEcyhQYWNrZXJEcml2ZXIuX2NjZU1vZHVsZU1hcCkpOyAvLyDnpoHmraLku47ov5nkupvmqKHlnZfph4zlr7zlhaVcblxuICAgICAgICBmb3IgKGxldCBpID0gMDsgaSA8IGRiSW5mb3MubGVuZ3RoOyArK2kpIHtcbiAgICAgICAgICAgIGNvbnN0IHRhcmdldFBhdGggPSBkYkluZm9zW2ldLnRhcmdldDtcbiAgICAgICAgICAgIGNvbnN0IGRiUGF0dGVybiA9IHBzLmpvaW4odGFyZ2V0UGF0aCwgJyoqLyonKTtcbiAgICAgICAgICAgIGNvbnN0IGRiRWRpdG9yUGF0dGVybiA9IHBzLmpvaW4odGFyZ2V0UGF0aCwgJyoqJywgJ2VkaXRvcicsICcqKi8qJyk7XG4gICAgICAgICAgICByZXN0cmljdGlvbnNbaV0gPSB7XG4gICAgICAgICAgICAgICAgaW1wb3J0ZXJQYXR0ZXJuczogW2RiUGF0dGVybiwgJyEnICsgZGJFZGl0b3JQYXR0ZXJuXSwgLy8gVE9ETzog5aaC5p6c6ZyA6KaB5YW85a655bCx6aG555uu77yM5YiZ6Lev5b6E5LiN6IO96L+Z5LmI6YWN572u77yM562J57yW6L6R5Zmo5o+Q5L6b5p+l6K+i5o6l5Y+jXG4gICAgICAgICAgICAgICAgYmFuU291cmNlUGF0dGVybnMsXG4gICAgICAgICAgICB9O1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHVibGljIHN0YXRpYyBxdWVyeUNDRU1vZHVsZU1hcCgpOiBDQ0VNb2R1bGVNYXAge1xuICAgICAgICBjb25zdCBjY2VNb2R1bGVNYXBMb2NhdGlvbiA9IHBzLmpvaW4oX19kaXJuYW1lLCAnLi4vLi4vLi4vLi4vc3RhdGljL3NjcmlwdGluZy9jY2UtbW9kdWxlLmpzb25jJyk7XG4gICAgICAgIGNvbnN0IGNjZU1vZHVsZU1hcCA9IEpTT041LnBhcnNlKGZzLnJlYWRGaWxlU3luYyhjY2VNb2R1bGVNYXBMb2NhdGlvbiwgJ3V0ZjgnKSkgYXMgQ0NFTW9kdWxlTWFwO1xuICAgICAgICBjY2VNb2R1bGVNYXAubWFwTG9jYXRpb24gPSBjY2VNb2R1bGVNYXBMb2NhdGlvbjtcbiAgICAgICAgcmV0dXJuIGNjZU1vZHVsZU1hcDtcbiAgICB9XG5cbiAgICAvKirmnoTlu7rku7vliqHnmoTlp5TmiZjvvIzlnKjmnoTlu7rkuYvliY3kvJrmiorlp5TmiZjph4zpnaLnmoTmiYDmnInlhoXlrrnmiafooYwgKi9cbiAgICBwdWJsaWMgcmVhZG9ubHkgYmVmb3JlRWRpdG9yQnVpbGREZWxlZ2F0ZTogQXN5bmNEZWxlZ2F0ZTwoY2hhbmdlczogTW9kaWZpZWRBc3NldENoYW5nZVtdKSA9PiBQcm9taXNlPHZvaWQ+PiA9IG5ldyBBc3luY0RlbGVnYXRlKCk7XG4gICAgcHVibGljIGJ1c3koKSB7XG4gICAgICAgIHJldHVybiB0aGlzLl9idWlsZGluZztcbiAgICB9XG5cbiAgICBwdWJsaWMgYXN5bmMgdXBkYXRlRGJJbmZvcyhkYkluZm86IERCSW5mbywgZGJDaGFuZ2VUeXBlOiBEQkNoYW5nZVR5cGUpIHtcbiAgICAgICAgY29uc3Qgb2xkRGJJbmZvU2l6ZSA9IHRoaXMuX2RiSW5mb3MubGVuZ3RoO1xuICAgICAgICBpZiAoZGJDaGFuZ2VUeXBlID09PSBEQkNoYW5nZVR5cGUuYWRkKSB7XG4gICAgICAgICAgICBpZiAoIXRoaXMuX2RiSW5mb3Muc29tZShpdGVtID0+IGl0ZW0uZGJJRCA9PT0gZGJJbmZvLmRiSUQpKSB7XG4gICAgICAgICAgICAgICAgdGhpcy5fZGJJbmZvcy5wdXNoKGRiSW5mbyk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0gZWxzZSBpZiAoZGJDaGFuZ2VUeXBlID09PSBEQkNoYW5nZVR5cGUucmVtb3ZlKSB7XG4gICAgICAgICAgICB0aGlzLl9kYkluZm9zID0gdGhpcy5fZGJJbmZvcy5maWx0ZXIoaXRlbSA9PiBpdGVtLmRiSUQgIT09IGRiSW5mby5kYklEKTtcbiAgICAgICAgICAgIGNvbnN0IHNjcmlwdEluZm9zID0gdGhpcy5fYXNzZXREYkludGVyb3AucmVtb3ZlVHNTY3JpcHRJbmZvQ2FjaGUoZGJJbmZvLnRhcmdldCk7XG4gICAgICAgICAgICBzY3JpcHRJbmZvcy5mb3JFYWNoKChpbmZvKSA9PiB7XG4gICAgICAgICAgICAgICAgdGhpcy5fYXNzZXRDaGFuZ2VRdWV1ZS5wdXNoKHtcbiAgICAgICAgICAgICAgICAgICAgdHlwZTogQXNzZXRBY3Rpb25FbnVtLmRlbGV0ZSxcbiAgICAgICAgICAgICAgICAgICAgaW1wb3J0ZXI6ICd0eXBlc2NyaXB0JyxcbiAgICAgICAgICAgICAgICAgICAgZmlsZVBhdGg6IGluZm8uZmlsZVBhdGgsXG4gICAgICAgICAgICAgICAgICAgIHV1aWQ6IGluZm8udXVpZCxcbiAgICAgICAgICAgICAgICAgICAgaXNQbHVnaW5TY3JpcHQ6IGluZm8uaXNQbHVnaW5TY3JpcHQsXG4gICAgICAgICAgICAgICAgICAgIHVybDogaW5mby51cmwsXG4gICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfVxuICAgICAgICBpZiAob2xkRGJJbmZvU2l6ZSA9PT0gdGhpcy5fZGJJbmZvcy5sZW5ndGgpIHtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgICBjb25zdCBzZWxmID0gdGhpcztcbiAgICAgICAgY29uc3QgdXBkYXRlID0gYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgUGFja2VyRHJpdmVyLl91cGRhdGVJbXBvcnRSZXN0cmljdGlvbnModGhpcy5fZGJJbmZvcyk7XG4gICAgICAgICAgICBjb25zdCBhc3NldERhdGFiYXNlRG9tYWlucyA9IGF3YWl0IHRoaXMuX2Fzc2V0RGJJbnRlcm9wLnF1ZXJ5QXNzZXREb21haW5zKHRoaXMuX2RiSW5mb3MpO1xuICAgICAgICAgICAgc2VsZi5fbG9nZ2VyLmRlYnVnKFxuICAgICAgICAgICAgICAgICdSZXNldCBkYXRhYmFzZXMuICcgK1xuICAgICAgICAgICAgICAgIGBFbnVtZXJhdGVkIGRvbWFpbnM6ICR7SlNPTi5zdHJpbmdpZnkoYXNzZXREYXRhYmFzZURvbWFpbnMsIHVuZGVmaW5lZCwgMil9YCk7XG5cblxuICAgICAgICAgICAgY29uc3QgdHNCdWlsZGVyID0gc2VsZi5fdHNCdWlsZGVyO1xuICAgICAgICAgICAgdHNCdWlsZGVyLnNldERiVVJMSW5mb3ModGhpcy5fZGJJbmZvcyk7XG4gICAgICAgICAgICBjb25zdCByZWFsVHNDb25maWdQYXRoID0gdHNCdWlsZGVyLmdldFJlYWxUc0NvbmZpZ1BhdGgoKTtcbiAgICAgICAgICAgIGNvbnN0IHByb2plY3RQYXRoID0gdHNCdWlsZGVyLmdldFByb2plY3RQYXRoKCk7XG4gICAgICAgICAgICBjb25zdCBjb21waWxlck9wdGlvbnMgPSBhd2FpdCB0c0J1aWxkZXIuZ2V0Q29tcGlsZXJPcHRpb25zKCk7XG4gICAgICAgICAgICBjb25zdCBpbnRlcm5hbERiVVJMSW5mb3MgPSBhd2FpdCB0c0J1aWxkZXIuZ2V0SW50ZXJuYWxEYlVSTEluZm9zKCk7XG4gICAgICAgICAgICBzZWxmLmxhbmd1YWdlU2VydmljZSA9IG5ldyBMYW5ndWFnZVNlcnZpY2VBZGFwdGVyKHJlYWxUc0NvbmZpZ1BhdGgsIHByb2plY3RQYXRoLCBzZWxmLmJlZm9yZUVkaXRvckJ1aWxkRGVsZWdhdGUsIGNvbXBpbGVyT3B0aW9ucywgaW50ZXJuYWxEYlVSTEluZm9zKTtcbiAgICAgICAgICAgIGZvciAoY29uc3QgdGFyZ2V0IG9mIE9iamVjdC52YWx1ZXModGhpcy5fdGFyZ2V0cykpIHtcbiAgICAgICAgICAgICAgICB0YXJnZXQudXBkYXRlRGJJbmZvcyh0aGlzLl9kYkluZm9zKTtcbiAgICAgICAgICAgICAgICBhd2FpdCB0YXJnZXQuc2V0QXNzZXREYXRhYmFzZURvbWFpbnMoYXNzZXREYXRhYmFzZURvbWFpbnMpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9O1xuICAgICAgICBpZiAodGhpcy5idXN5KCkpIHtcbiAgICAgICAgICAgIHRoaXMuX2JlZm9yZUJ1aWxkVGFza3MucHVzaCgoKSA9PiB7XG4gICAgICAgICAgICAgICAgdXBkYXRlKCk7XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIGF3YWl0IHVwZGF0ZSgpO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgZGlzcGF0Y2hBc3NldENoYW5nZXMoYXNzZXRDaGFuZ2U6IEFzc2V0Q2hhbmdlSW5mbykge1xuICAgICAgICB0aGlzLl9hc3NldERiSW50ZXJvcC5vbkFzc2V0Q2hhbmdlKGFzc2V0Q2hhbmdlKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDku44gYXNzZXQtZGIg6I635Y+W5omA5pyJ5pWw5o2u5bm25p6E5bu677yM5YyF5ZCrIHRzIOWSjCBqcyDohJrmnKzjgIJcbiAgICAgKiBBc3NldENoYW5nZSBmb3JtYXQ6XG4gICAgICogIHtcbiAgICAgKiAgICAgIHR5cGU6IEFzc2V0Q2hhbmdlVHlwZS5hZGQsXG4gICAgICAgICAgICB1dWlkOiBhc3NldEluZm8udXVpZCxcbiAgICAgICAgICAgIGZpbGVQYXRoOiBhc3NldEluZm8uZmlsZSxcbiAgICAgICAgICAgIHVybDogZ2V0VVJMKGFzc2V0SW5mbyksXG4gICAgICAgICAgICBpc1BsdWdpblNjcmlwdDogaXNQbHVnaW5TY3JpcHQobWV0YSB8fCBhc3NldEluZm8ubWV0YSEpLFxuICAgICAqICB9XG4gICAgICogQHBhcmFtIGFzc2V0Q2hhbmdlcyDotYTmupDlj5jmm7TliJfooahcbiAgICAgKiBAcGFyYW0gdGFza0lkIOS7u+WKoUlE77yM55So5LqO6Lef6Liq5Lu75Yqh54q25oCBXG4gICAgICovXG4gICAgcHVibGljIGFzeW5jIGJ1aWxkKGNoYW5nZUluZm9zPzogQXNzZXRDaGFuZ2VJbmZvW10sIHRhc2tJZD86IHN0cmluZykge1xuICAgICAgICBjb25zdCBsb2dnZXIgPSB0aGlzLl9sb2dnZXI7XG5cbiAgICAgICAgbG9nZ2VyLmRlYnVnKCdQdWxsaW5nIGFzc2V0LWRiLicpO1xuXG4gICAgICAgIGNvbnN0IHQxID0gcGVyZm9ybWFuY2Uubm93KCk7XG4gICAgICAgIGlmIChjaGFuZ2VJbmZvcyAmJiBjaGFuZ2VJbmZvcy5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICBjaGFuZ2VJbmZvcy5mb3JFYWNoKGNoYW5nZUluZm8gPT4ge1xuICAgICAgICAgICAgICAgIHRoaXMuX2Fzc2V0RGJJbnRlcm9wLm9uQXNzZXRDaGFuZ2UoY2hhbmdlSW5mbyk7XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIGNvbnN0IGFzc2V0Q2hhbmdlcyA9IHRoaXMuX2Fzc2V0RGJJbnRlcm9wLmdldEFzc2V0Q2hhbmdlUXVldWUoKTtcbiAgICAgICAgICAgIHRoaXMuX2Fzc2V0Q2hhbmdlUXVldWUucHVzaCguLi5hc3NldENoYW5nZXMpO1xuICAgICAgICAgICAgdGhpcy5fYXNzZXREYkludGVyb3AucmVzZXRBc3NldENoYW5nZVF1ZXVlKCk7XG4gICAgICAgIH1cbiAgICAgICAgY29uc3QgdDIgPSBwZXJmb3JtYW5jZS5ub3coKTtcblxuICAgICAgICBsb2dnZXIuZGVidWcoYEZldGNoIGFzc2V0LWRiIGNvc3Q6ICR7dDIgLSB0MX1tcy5gKTtcblxuICAgICAgICBhd2FpdCB0aGlzLl9zdGFydEJ1aWxkKHRhc2tJZCk7XG4gICAgfVxuXG4gICAgcHVibGljIGFzeW5jIGNsZWFyQ2FjaGUoKSB7XG4gICAgICAgIGlmICh0aGlzLl9jbGVhcmluZykge1xuICAgICAgICAgICAgdGhpcy5fbG9nZ2VyLmRlYnVnKCdGYWlsZWQgdG8gY2xlYXIgY2FjaGU6IHByZXZpb3VzIGNsZWFyaW5nIGhhdmUgbm90IGZpbmlzaGVkIHlldC4nKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgICBpZiAodGhpcy5idXN5KCkpIHtcbiAgICAgICAgICAgIHRoaXMuX2xvZ2dlci5lcnJvcignRmFpbGVkIHRvIGNsZWFyIGNhY2hlOiB0aGUgYnVpbGRpbmcgaXMgc3RpbGwgd29ya2luZyBpbiBwcm9ncmVzcy4nKTtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgICB0aGlzLl9jbGVhcmluZyA9IHRydWU7XG4gICAgICAgIGZvciAoY29uc3QgW25hbWUsIHRhcmdldF0gb2YgT2JqZWN0LmVudHJpZXModGhpcy5fdGFyZ2V0cykpIHtcbiAgICAgICAgICAgIHRoaXMuX2xvZ2dlci5kZWJ1ZyhgQ2xlYXIgY2FjaGUgb2YgdGFyZ2V0ICR7bmFtZX1gKTtcbiAgICAgICAgICAgIGF3YWl0IHRhcmdldC5jbGVhckNhY2hlKCk7XG4gICAgICAgIH1cbiAgICAgICAgdGhpcy5fbG9nZ2VyLmRlYnVnKCdSZXF1ZXN0IGJ1aWxkIGFmdGVyIGNsZWFyaW5nLi4uJyk7XG4gICAgICAgIGF3YWl0IHRoaXMuYnVpbGQoW10pO1xuICAgICAgICB0aGlzLl9jbGVhcmluZyA9IGZhbHNlO1xuICAgIH1cblxuICAgIHB1YmxpYyBnZXRRdWlja1BhY2tMb2FkZXJDb250ZXh0KHRhcmdldE5hbWU6IFRhcmdldE5hbWUpIHtcbiAgICAgICAgdGhpcy5fd2Fybk1pc3NpbmdUYXJnZXQodGFyZ2V0TmFtZSk7XG4gICAgICAgIGlmICh0YXJnZXROYW1lIGluIHRoaXMuX3RhcmdldHMpIHtcbiAgICAgICAgICAgIHJldHVybiB0aGlzLl90YXJnZXRzW3RhcmdldE5hbWVdLnF1aWNrUGFja0xvYWRlckNvbnRleHQ7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICByZXR1cm4gdW5kZWZpbmVkO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHVibGljIGlzUmVhZHkodGFyZ2V0TmFtZTogVGFyZ2V0TmFtZSkge1xuICAgICAgICB0aGlzLl93YXJuTWlzc2luZ1RhcmdldCh0YXJnZXROYW1lKTtcbiAgICAgICAgaWYgKHRhcmdldE5hbWUgaW4gdGhpcy5fdGFyZ2V0cykge1xuICAgICAgICAgICAgcmV0dXJuIHRoaXMuX3RhcmdldHNbdGFyZ2V0TmFtZV0ucmVhZHk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICByZXR1cm4gdW5kZWZpbmVkO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog6I635Y+W5b2T5YmN5q2j5Zyo5omn6KGM55qE57yW6K+R5Lu75YqhSURcbiAgICAgKiBAcmV0dXJucyDku7vliqFJRO+8jOWmguaenOayoeacieato+WcqOaJp+ihjOeahOS7u+WKoeWImei/lOWbnm51bGxcbiAgICAgKi9cbiAgICBwdWJsaWMgZ2V0Q3VycmVudFRhc2tJZCgpOiBzdHJpbmcgfCBudWxsIHtcbiAgICAgICAgcmV0dXJuIHRoaXMuX2N1cnJlbnRUYXNrSWQ7XG4gICAgfVxuXG4gICAgcHVibGljIHF1ZXJ5U2NyaXB0RGVwcyhxdWVyeVBhdGg6IHN0cmluZyk6IHN0cmluZ1tdIHtcbiAgICAgICAgY29uc3Qgc2NyaXB0UGF0aDogc3RyaW5nID0gcGF0aC5ub3JtYWxpemUocXVlcnlQYXRoKS5yZXBsYWNlKC9cXFxcL2csICcvJyk7XG4gICAgICAgIHRoaXMuX3RyYW5zZm9ybURlcHNHcmFwaCgpO1xuICAgICAgICBpZiAodGhpcy5fZGVwc0dyYXBoQ2FjaGVbc2NyaXB0UGF0aF0pIHtcbiAgICAgICAgICAgIHJldHVybiBBcnJheS5mcm9tKHRoaXMuX2RlcHNHcmFwaENhY2hlW3NjcmlwdFBhdGhdKTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gW107XG4gICAgfVxuICAgIHB1YmxpYyBxdWVyeVNjcmlwdFVzZXJzKHF1ZXJ5UGF0aDogc3RyaW5nKTogc3RyaW5nW10ge1xuICAgICAgICBjb25zdCBzY3JpcHRQYXRoOiBzdHJpbmcgPSBwYXRoLm5vcm1hbGl6ZShxdWVyeVBhdGgpLnJlcGxhY2UoL1xcXFwvZywgJy8nKTtcbiAgICAgICAgdGhpcy5fdHJhbnNmb3JtRGVwc0dyYXBoKCk7XG4gICAgICAgIGlmICh0aGlzLl91c2VkR3JhcGhDYWNoZVtzY3JpcHRQYXRoXSkge1xuICAgICAgICAgICAgcmV0dXJuIEFycmF5LmZyb20odGhpcy5fdXNlZEdyYXBoQ2FjaGVbc2NyaXB0UGF0aF0pO1xuICAgICAgICB9XG4gICAgICAgIHJldHVybiBbXTtcbiAgICB9XG5cbiAgICBwdWJsaWMgYXN5bmMgc2h1dERvd24oKSB7XG4gICAgICAgIGF3YWl0IHRoaXMuZGVzdHJveWVkKCk7XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBfZGJJbmZvczogREJJbmZvW10gPSBbXTtcbiAgICBwcml2YXRlIF90c0J1aWxkZXI6IFR5cGVTY3JpcHRDb25maWdCdWlsZGVyO1xuICAgIHByaXZhdGUgX2NsZWFyaW5nID0gZmFsc2U7XG4gICAgcHJpdmF0ZSBfdGFyZ2V0czogUmVjb3JkPFRhcmdldE5hbWUsIFBhY2tUYXJnZXQ+ID0ge307XG4gICAgcHJpdmF0ZSBfbG9nZ2VyOiBQYWNrZXJEcml2ZXJMb2dnZXI7XG4gICAgcHJpdmF0ZSBfc3RhdHNRdWVyeTogU3RhdHNRdWVyeTtcbiAgICBwcml2YXRlIHJlYWRvbmx5IF9hc3NldERiSW50ZXJvcDogQXNzZXREYkludGVyb3A7XG4gICAgcHJpdmF0ZSBfYXNzZXRDaGFuZ2VRdWV1ZTogQXNzZXRDaGFuZ2VbXSA9IFtdO1xuICAgIHByaXZhdGUgX2J1aWxkaW5nID0gZmFsc2U7XG4gICAgcHJpdmF0ZSBfZmVhdHVyZUNoYW5nZWQgPSBmYWxzZTtcbiAgICBwcml2YXRlIF9iZWZvcmVCdWlsZFRhc2tzOiAoKCkgPT4gdm9pZClbXSA9IFtdO1xuICAgIHByaXZhdGUgX2RlcHNHcmFwaDogUmVjb3JkPHN0cmluZywgc3RyaW5nW10+ID0ge307XG4gICAgcHJpdmF0ZSBfbmVlZFVwZGF0ZURlcHNDYWNoZSA9IGZhbHNlO1xuICAgIHByaXZhdGUgX3VzZWRHcmFwaENhY2hlOiBSZWNvcmQ8c3RyaW5nLCBTZXQ8c3RyaW5nPj4gPSB7fTtcbiAgICBwcml2YXRlIF9kZXBzR3JhcGhDYWNoZTogUmVjb3JkPHN0cmluZywgU2V0PHN0cmluZz4+ID0ge307XG4gICAgcHJpdmF0ZSBzdGF0aWMgX2NjZU1vZHVsZU1hcDogQ0NFTW9kdWxlTWFwO1xuICAgIHByaXZhdGUgc3RhdGljIF9pbXBvcnRSZXN0cmljdGlvbnM6IGFueVtdID0gW107XG4gICAgcHJpdmF0ZSBfaW5pdCA9IGZhbHNlO1xuICAgIHByaXZhdGUgX2ZlYXR1cmVzOiBzdHJpbmdbXSA9IFtdO1xuICAgIHByaXZhdGUgX2N1cnJlbnRUYXNrSWQ6IHN0cmluZyB8IG51bGwgPSBudWxsO1xuXG4gICAgcHJpdmF0ZSBjb25zdHJ1Y3RvcihidWlsZGVyOiBUeXBlU2NyaXB0Q29uZmlnQnVpbGRlciwgdGFyZ2V0czogUGFja2VyRHJpdmVyWydfdGFyZ2V0cyddLCBzdGF0c1F1ZXJ5OiBTdGF0c1F1ZXJ5LCBsb2dnZXI6IFBhY2tlckRyaXZlckxvZ2dlcikge1xuICAgICAgICB0aGlzLl90c0J1aWxkZXIgPSBidWlsZGVyO1xuICAgICAgICB0aGlzLl90YXJnZXRzID0gdGFyZ2V0cztcbiAgICAgICAgdGhpcy5fc3RhdHNRdWVyeSA9IHN0YXRzUXVlcnk7XG4gICAgICAgIHRoaXMuX2xvZ2dlciA9IGxvZ2dlcjtcbiAgICAgICAgdGhpcy5fYXNzZXREYkludGVyb3AgPSBuZXcgQXNzZXREYkludGVyb3AoKTtcbiAgICB9XG5cbiAgICBwdWJsaWMgc2V0IGZlYXR1cmVzKGZlYXR1cmVzOiBzdHJpbmdbXSkge1xuICAgICAgICB0aGlzLl9mZWF0dXJlcyA9IGZlYXR1cmVzO1xuICAgICAgICB0aGlzLl9mZWF0dXJlQ2hhbmdlZCA9IHRydWU7XG4gICAgfVxuXG4gICAgcHVibGljIGFzeW5jIGluaXQoZmVhdHVyZXM6IHN0cmluZ1tdKSB7XG4gICAgICAgIGlmICh0aGlzLl9pbml0KSB7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cbiAgICAgICAgdGhpcy5faW5pdCA9IHRydWU7XG4gICAgICAgIHRoaXMuX2ZlYXR1cmVzID0gZmVhdHVyZXM7XG4gICAgICAgIGF3YWl0IHRoaXMuX3N5bmNFbmdpbmVGZWF0dXJlcyhmZWF0dXJlcyk7XG4gICAgfVxuXG4gICAgcHVibGljIGFzeW5jIHF1ZXJ5U2hhcmVkU2V0dGluZ3MoKTogUHJvbWlzZTxTaGFyZWRTZXR0aW5ncz4ge1xuICAgICAgICByZXR1cm4gcXVlcnlTaGFyZWRTZXR0aW5ncyh0aGlzLl9sb2dnZXIpO1xuICAgIH1cblxuICAgIGFzeW5jIGRlc3Ryb3llZCgpIHtcbiAgICAgICAgdGhpcy5faW5pdCA9IGZhbHNlO1xuICAgICAgICBhd2FpdCB0aGlzLl9hc3NldERiSW50ZXJvcC5kZXN0cm95ZWQoKTtcbiAgICB9XG5cbiAgICBwcml2YXRlIF93YXJuTWlzc2luZ1RhcmdldCh0YXJnZXROYW1lOiBUYXJnZXROYW1lKSB7XG4gICAgICAgIGlmICghKHRhcmdldE5hbWUgaW4gdGhpcy5fdGFyZ2V0cykpIHtcbiAgICAgICAgICAgIGNvbnNvbGUud2FybihgSW52YWxpZCBwYWNrIHRhcmdldDogJHt0YXJnZXROYW1lfS4gRXhpc3RpbmcgdGFyZ2V0cyBhcmU6ICR7T2JqZWN0LmtleXModGhpcy5fdGFyZ2V0cyl9YCk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDlvIDlp4vkuIDmrKHmnoTlu7rjgIJcbiAgICAgKiBAcGFyYW0gdGFza0lkIOS7u+WKoUlE77yM55So5LqO6Lef6Liq5Lu75Yqh54q25oCBXG4gICAgICovXG4gICAgcHJpdmF0ZSBhc3luYyBfc3RhcnRCdWlsZCh0YXNrSWQ/OiBzdHJpbmcpIHtcbiAgICAgICAgLy8g55uu5YmN5LiN6IO955u05o6l6Lez6L+H77yM5Zug5Li66LCD55So57yW6K+R5o6l5Y+j5pe25piv5pyf5pyb56uL5Y2z5omn6KGM55qE77yM5aaC5p6c6Lez6L+H5Lya5a+86Ie057yW6K+R5Lu75Yqh5peg5rOV5omn6KGM44CCXG4gICAgICAgIC8vIGlmICh0aGlzLl9idWlsZGluZykge1xuICAgICAgICAvLyAgICAgdGhpcy5fbG9nZ2VyLmRlYnVnKCdCdWlsZCBpdGVyYXRpb24gYWxyZWFkeSBzdGFydGVkLCBza2lwLicpO1xuICAgICAgICAvLyAgICAgcmV0dXJuO1xuICAgICAgICAvLyB9XG4gICAgICAgIHRoaXMuX2J1aWxkaW5nID0gdHJ1ZTtcbiAgICAgICAgdGhpcy5fY3VycmVudFRhc2tJZCA9IHRhc2tJZCB8fCBudWxsO1xuICAgICAgICBldmVudEVtaXR0ZXIuZW1pdCgnY29tcGlsZS1zdGFydCcsICdwcm9qZWN0JywgdGFza0lkKTtcblxuICAgICAgICB0aGlzLl9sb2dnZXIuY2xlYXIoKTtcbiAgICAgICAgdGhpcy5fbG9nZ2VyLmRlYnVnKFxuICAgICAgICAgICAgJ0J1aWxkIGl0ZXJhdGlvbiBzdGFydHMuXFxuJyArXG4gICAgICAgICAgICBgTnVtYmVyIG9mIGFjY3VtdWxhdGVkIGFzc2V0IGNoYW5nZXM6ICR7dGhpcy5fYXNzZXRDaGFuZ2VRdWV1ZS5sZW5ndGh9XFxuYCArXG4gICAgICAgICAgICBgRmVhdHVyZSBjaGFuZ2VkOiAke3RoaXMuX2ZlYXR1cmVDaGFuZ2VkfWAgK1xuICAgICAgICAgICAgKHRhc2tJZCA/IGBcXG5UYXNrIElEOiAke3Rhc2tJZH1gIDogJycpLFxuICAgICAgICApO1xuICAgICAgICBpZiAodGhpcy5fZmVhdHVyZUNoYW5nZWQpIHtcbiAgICAgICAgICAgIHRoaXMuX2ZlYXR1cmVDaGFuZ2VkID0gZmFsc2U7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLl9zeW5jRW5naW5lRmVhdHVyZXModGhpcy5fZmVhdHVyZXMpO1xuICAgICAgICB9XG4gICAgICAgIGNvbnN0IGFzc2V0Q2hhbmdlcyA9IHRoaXMuX2Fzc2V0Q2hhbmdlUXVldWU7XG4gICAgICAgIHRoaXMuX2Fzc2V0Q2hhbmdlUXVldWUgPSBbXTtcbiAgICAgICAgY29uc3QgYmVmb3JlVGFza3MgPSB0aGlzLl9iZWZvcmVCdWlsZFRhc2tzLnNsaWNlKCk7XG4gICAgICAgIHRoaXMuX2JlZm9yZUJ1aWxkVGFza3MubGVuZ3RoID0gMDtcbiAgICAgICAgZm9yIChjb25zdCBiZWZvcmVUYXNrIG9mIGJlZm9yZVRhc2tzKSB7XG4gICAgICAgICAgICBiZWZvcmVUYXNrKCk7XG4gICAgICAgIH1cbiAgICAgICAgYXdhaXQgdGhpcy5iZWZvcmVFZGl0b3JCdWlsZERlbGVnYXRlLmRpc3BhdGNoKGFzc2V0Q2hhbmdlcy5maWx0ZXIoaXRlbSA9PiBpdGVtLnR5cGUgPT09IEFzc2V0QWN0aW9uRW51bS5jaGFuZ2UpIGFzIE1vZGlmaWVkQXNzZXRDaGFuZ2VbXSk7XG4gICAgICAgIGNvbnN0IG5vbkRUU0NoYW5nZXMgPSBhc3NldENoYW5nZXMuZmlsdGVyKGl0ZW0gPT4gIWl0ZW0uZmlsZVBhdGguZW5kc1dpdGgoJy5kLnRzJykpO1xuICAgICAgICAvLyBUT0RPIOebruWJjeW5tuS4jemcgOimgeWkmuS4qiB0YXJnZXRzIOWPr+S7peeugOWMllxuICAgICAgICBmb3IgKGNvbnN0IFssIHRhcmdldF0gb2YgT2JqZWN0LmVudHJpZXModGhpcy5fdGFyZ2V0cykpIHtcbiAgICAgICAgICAgIGlmIChhc3NldENoYW5nZXMubGVuZ3RoICE9PSAwKSB7XG4gICAgICAgICAgICAgICAgYXdhaXQgdGFyZ2V0LmFwcGx5QXNzZXRDaGFuZ2VzKG5vbkRUU0NoYW5nZXMpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgY29uc3QgYnVpbGRSZXN1bHQgPSBhd2FpdCB0YXJnZXQuYnVpbGQoKTtcbiAgICAgICAgICAgIGlmIChidWlsZFJlc3VsdC5lcnIpIHtcbiAgICAgICAgICAgICAgICB0aGlzLl9idWlsZGluZyA9IGZhbHNlO1xuICAgICAgICAgICAgICAgIHRoaXMuX2N1cnJlbnRUYXNrSWQgPSBudWxsO1xuICAgICAgICAgICAgICAgIHRoaXMuX2RlbGV0ZUVyckZpbGUoKGJ1aWxkUmVzdWx0LmVyciBhcyBhbnkpLmZpbGUpO1xuICAgICAgICAgICAgICAgIGV2ZW50RW1pdHRlci5lbWl0KCdjb21waWxlZCcsICdwcm9qZWN0Jyk7XG4gICAgICAgICAgICAgICAgdGhyb3cgYnVpbGRSZXN1bHQuZXJyO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgYnVpbGRSZXN1bHQuZGVwc0dyYXBoICYmICh0aGlzLl9kZXBzR3JhcGggPSBidWlsZFJlc3VsdC5kZXBzR3JhcGgpOyAvLyDmm7TmlrDkvp3otZblm75cbiAgICAgICAgICAgIHRoaXMuX25lZWRVcGRhdGVEZXBzQ2FjaGUgPSB0cnVlO1xuICAgICAgICB9XG4gICAgICAgIHRoaXMuX2J1aWxkaW5nID0gZmFsc2U7XG4gICAgICAgIHRoaXMuX2N1cnJlbnRUYXNrSWQgPSBudWxsO1xuXG4gICAgICAgIGV2ZW50RW1pdHRlci5lbWl0KCdjb21waWxlZCcsICdwcm9qZWN0Jyk7XG5cbiAgICB9XG5cbiAgICBwcml2YXRlIF9kZWxldGVFcnJGaWxlKGZpbGVQYXRoOiBzdHJpbmcgfCB1bmRlZmluZWQpIHtcbiAgICAgICAgaWYgKCFmaWxlUGF0aCkgcmV0dXJuO1xuICAgICAgICBmb3IgKGNvbnN0IFssIHRhcmdldF0gb2YgT2JqZWN0LmVudHJpZXModGhpcy5fdGFyZ2V0cykpIHtcbiAgICAgICAgICAgIHRhcmdldC5kZWxldGVDYWNoZUZpbGUoZmlsZVBhdGgpO1xuICAgICAgICB9XG4gICAgfVxuXG5cbiAgICBwcml2YXRlIHN0YXRpYyBhc3luYyBfY3JlYXRlSW5jcmVtZW50YWxSZWNvcmQobG9nZ2VyOiBMb2dnZXIpOiBQcm9taXNlPEluY3JlbWVudGFsUmVjb3JkPiB7XG4gICAgICAgIGNvbnN0IHNoYXJlZE1vZExvT3B0aW9ucyA9IGF3YWl0IHF1ZXJ5U2hhcmVkU2V0dGluZ3MobG9nZ2VyKTtcblxuICAgICAgICBjb25zdCBpbmNyZW1lbnRhbFJlY29yZDogSW5jcmVtZW50YWxSZWNvcmQgPSB7XG4gICAgICAgICAgICB2ZXJzaW9uOiBWRVJTSU9OLFxuICAgICAgICAgICAgY29uZmlnOiB7XG4gICAgICAgICAgICAgICAgLi4uc2hhcmVkTW9kTG9PcHRpb25zLFxuICAgICAgICAgICAgfSxcbiAgICAgICAgfTtcblxuICAgICAgICBjb25zdCBwcmV2aWV3QnJvd3NlcnNMaXN0Q29uZmlnRmlsZSA9IGF3YWl0IHNjcmlwdENvbmZpZy5nZXRQcm9qZWN0KCdwcmV2aWV3QnJvd3NlcnNsaXN0Q29uZmlnRmlsZScpIGFzIHN0cmluZztcbiAgICAgICAgaWYgKHByZXZpZXdCcm93c2Vyc0xpc3RDb25maWdGaWxlICYmIHByZXZpZXdCcm93c2Vyc0xpc3RDb25maWdGaWxlICE9PSAncHJvamVjdDovLycpIHtcbiAgICAgICAgICAgIGNvbnN0IHByZXZpZXdCcm93c2Vyc0xpc3RDb25maWdGaWxlUGF0aCA9IHVybDJwYXRoKHByZXZpZXdCcm93c2Vyc0xpc3RDb25maWdGaWxlIGFzIHN0cmluZyk7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIGlmIChwcmV2aWV3QnJvd3NlcnNMaXN0Q29uZmlnRmlsZVBhdGggJiYgZXhpc3RzU3luYyhwcmV2aWV3QnJvd3NlcnNMaXN0Q29uZmlnRmlsZVBhdGgpKSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IHByZXZpZXdUYXJnZXQgPSBhd2FpdCByZWFkQnJvd3NlcnNsaXN0VGFyZ2V0KHByZXZpZXdCcm93c2Vyc0xpc3RDb25maWdGaWxlUGF0aCk7XG4gICAgICAgICAgICAgICAgICAgIGlmIChwcmV2aWV3VGFyZ2V0KSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBpbmNyZW1lbnRhbFJlY29yZC5jb25maWcucHJldmlld1RhcmdldCA9IHByZXZpZXdUYXJnZXQ7XG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgICBsb2dnZXIud2FybihgUHJldmlldyB0YXJnZXQgY29uZmlnIGZpbGUgbm90IGZvdW5kLiAke3ByZXZpZXdCcm93c2Vyc0xpc3RDb25maWdGaWxlUGF0aCB8fCBwcmV2aWV3QnJvd3NlcnNMaXN0Q29uZmlnRmlsZX1gKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgICAgIGxvZ2dlci5lcnJvcihgRmFpbGVkIHRvIGxvYWQgcHJldmlldyB0YXJnZXQgY29uZmlnIGZpbGUgYXQgJHtwcmV2aWV3QnJvd3NlcnNMaXN0Q29uZmlnRmlsZVBhdGggfHwgcHJldmlld0Jyb3dzZXJzTGlzdENvbmZpZ0ZpbGV9OiAke2Vycm9yfWApO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIGluY3JlbWVudGFsUmVjb3JkO1xuICAgIH1cblxuICAgIHByaXZhdGUgc3RhdGljIGFzeW5jIF92YWxpZGF0ZUluY3JlbWVudGFsUmVjb3JkKFxuICAgICAgICByZWNvcmQ6IEluY3JlbWVudGFsUmVjb3JkLFxuICAgICAgICByZWNvcmRGaWxlOiBzdHJpbmcsXG4gICAgICAgIHRhcmdldFdvcmtzcGFjZUJhc2U6IHN0cmluZyxcbiAgICAgICAgbG9nZ2VyOiBMb2dnZXIsXG4gICAgKTogUHJvbWlzZTxib29sZWFuPiB7XG4gICAgICAgIGxldCBtYXRjaGVkID0gZmFsc2U7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBjb25zdCBvbGRSZWNvcmQ6IEluY3JlbWVudGFsUmVjb3JkID0gYXdhaXQgZnMucmVhZEpzb24ocmVjb3JkRmlsZSk7XG4gICAgICAgICAgICBtYXRjaGVkID0gbWF0Y2hPYmplY3QocmVjb3JkLCBvbGRSZWNvcmQpO1xuICAgICAgICAgICAgaWYgKG1hdGNoZWQpIHtcbiAgICAgICAgICAgICAgICBsb2dnZXIuZGVidWcoJ0luY3JlbWVudGFsIGZpbGUgc2VlbXMgZ3JlYXQuJyk7XG4gICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIGxvZ2dlci5kZWJ1ZyhcbiAgICAgICAgICAgICAgICAgICAgJ1tQYWNrZXJEcml2ZXJdIE9wdGlvbnMgZG9lc25cXCd0IG1hdGNoLlxcbicgK1xuICAgICAgICAgICAgICAgICAgICBgTGFzdDogJHtKU09OLnN0cmluZ2lmeShyZWNvcmQsIHVuZGVmaW5lZCwgMil9XFxuYCArXG4gICAgICAgICAgICAgICAgICAgIGBDdXJyZW50OiAke0pTT04uc3RyaW5naWZ5KG9sZFJlY29yZCwgdW5kZWZpbmVkLCAyKX1gLFxuICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgICAgICAgbG9nZ2VyLmRlYnVnKGBQYWNrZXIgZGVyaXZlciB2ZXJzaW9uIGZpbGUgbG9zdCBvciBmb3JtYXQgaW5jb3JyZWN0OiAke2Vycn1gKTtcbiAgICAgICAgfVxuXG4gICAgICAgIGlmICghbWF0Y2hlZCkge1xuICAgICAgICAgICAgbG9nZ2VyLmRlYnVnKCdDbGVhcmluZyBvdXQgdGhlIHRhcmdldHMuLi4nKTtcbiAgICAgICAgICAgIGF3YWl0IGZzLmVtcHR5RGlyKHRhcmdldFdvcmtzcGFjZUJhc2UpO1xuICAgICAgICAgICAgYXdhaXQgZnMub3V0cHV0SnNvbihyZWNvcmRGaWxlLCByZWNvcmQsIHsgc3BhY2VzOiAyIH0pO1xuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIG1hdGNoZWQ7XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBzdGF0aWMgYXN5bmMgX2dldEVuZ2luZUZlYXR1cmVzU2hpcHBlZEluRWRpdG9yKHN0YXRzUXVlcnk6IFN0YXRzUXVlcnkpIHtcbiAgICAgICAgLy8g5LuOIHYzLjguNSDlvIDlp4vvvIzmlK/mjIHmiYvliqjliqDovb0gV0FTTSDmqKHlnZfvvIzmj5DkvpvkuoYgbG9hZFdhc21Nb2R1bGVCb3gyRCwgbG9hZFdhc21Nb2R1bGVCdWxsZXQg562J5pa55rOV77yM6L+Z5Lqb5pa55rOV5piv5ZyoIGZlYXR1cmUg5YWl5Y+jICggZXhwb3J0cyDnm67lvZXkuIvnmoTmlofku7blr7zlh7rnmoQpXG4gICAgICAgIC8vIOS5i+WJjeWJlOmZpOi/meS6m+WQjuerryBmZWF0dXJlIOWFpeWPo++8jOW6lOivpeaYr+WcqCBodHRwczovL2dpdGh1Yi5jb20vY29jb3MvM2QtdGFza3MvaXNzdWVzLzU3NDcg5Lit55qE5bu66K6u44CCXG4gICAgICAgIC8vIOS9huWunumZheS4iu+8jOe8lui+keWZqOeOr+Wig+S4i+eahOW8leaTjuaJk+WMheeahOaXtuWAme+8jOW3sue7j+aKiuaJgOacieaooeWdl+aJk+i/myBidW5kbGVkL2luZGV4LmpzIOS4re+8jOinge+8mmh0dHBzOi8vZ2l0aHViLmNvbS9jb2Nvcy9jb2Nvcy1lZGl0b3IvYmxvYi8zLjguNS9hcHAvYnVpbHRpbi9lbmdpbmUvc3RhdGljL2VuZ2luZS1jb21waWxlci9zb3VyY2UvaW5kZXgudHMjTDExNCDjgIJcbiAgICAgICAgLy8g5ZCv5Yqo5byV5pOO5Lmf5omn6KGM5LqG5q+P5Liq5ZCO56uv55qE5Luj56CB77yM6K+m6KeB77yaaHR0cHM6Ly9naXRodWIuY29tL2NvY29zL2NvY29zLWVkaXRvci9ibG9iLzMuOC41L2FwcC9idWlsdGluL3NjZW5lL3NvdXJjZS9zY3JpcHQvM2QvbWFuYWdlci9zdGFydHVwL2VuZ2luZS9pbmRleC50cyNMOTcg44CCXG4gICAgICAgIC8vIOmhueebriBpbXBvcnQg55qEIGNjIOWcqOi/memHjOiiq+WKoOi9ve+8miBodHRwczovL2dpdGh1Yi5jb20vY29jb3MvY29jb3MtZWRpdG9yL2Jsb2IvMy44LjUvcGFja2FnZXMvbGliLXByb2dyYW1taW5nL3NyYy9leGVjdXRvci9pbmRleC50cyNMMzU1IFxuICAgICAgICAvLyDlhbbljIXlkKvnmoTlr7zlh7ogZmVhdHVyZXMg5piv5qC55o2uIF9nZXRFbmdpbmVGZWF0dXJlc1NoaXBwZWRJbkVkaXRvciDov5nkuKrlvZPliY3lh73mlbDov5Tlm57nmoQgZmVhdHVyZXMg5Yaz5a6a55qE44CC5Zug5q2k77yM5LiN5Lya5YyF5ZCrIGxvYWRXYXNtTW9kdWxlQm94MkTvvIwgbG9hZFdhc21Nb2R1bGVCdWxsZXTvvIwgbG9hZFdhc21Nb2R1bGVQaHlzWCDov5nlh6DkuKrlh73mlbDjgIJcbiAgICAgICAgLy8g6L+Z5Liq6YC76L6R6Lef5rWP6KeI5Zmo6aKE6KeI44CB5p6E5bu65ZCO55qE6L+Q6KGM5pe2546v5aKD6YO95pyJ5beu5byC77yM6ICM5LiU5rKh5pyJ5b+F6KaB77yM5o6S6Zmk6L+Z5Lqb5pa55rOV5Y+q5Lya5a+86Ie05beu5byC77yM5bm25LiN6IO95bim5p2l5YyF5L2T44CB5oCn6IO95pa56Z2i55qE5o+Q5Y2H44CCXG4gICAgICAgIHJldHVybiBzdGF0c1F1ZXJ5LmdldEZlYXR1cmVzKCk7XG5cbiAgICAgICAgLy8gY29uc3QgZWRpdG9yRmVhdHVyZXM6IHN0cmluZ1tdID0gc3RhdHNRdWVyeS5nZXRGZWF0dXJlcygpLmZpbHRlcigoZmVhdHVyZU5hbWUpID0+IHtcbiAgICAgICAgLy8gICAgIHJldHVybiAhW1xuICAgICAgICAvLyAgICAgICAgICdwaHlzaWNzLWFtbW8nLFxuICAgICAgICAvLyAgICAgICAgICdwaHlzaWNzLWJ1aWx0aW4nLFxuICAgICAgICAvLyAgICAgICAgICdwaHlzaWNzLWNhbm5vbicsXG4gICAgICAgIC8vICAgICAgICAgJ3BoeXNpY3MtcGh5c3gnLFxuICAgICAgICAvLyAgICAgICAgICdwaHlzaWNzLTJkLWJveDJkJyxcbiAgICAgICAgLy8gICAgICAgICAncGh5c2ljcy0yZC1idWlsdGluJyxcbiAgICAgICAgLy8gICAgIF0uaW5jbHVkZXMoZmVhdHVyZU5hbWUpO1xuICAgICAgICAvLyB9KTtcbiAgICAgICAgLy8gcmV0dXJuIGVkaXRvckZlYXR1cmVzO1xuICAgIH1cblxuICAgIHByaXZhdGUgYXN5bmMgX3N5bmNFbmdpbmVGZWF0dXJlcyhmZWF0dXJlczogc3RyaW5nW10pIHtcbiAgICAgICAgdGhpcy5fbG9nZ2VyLmRlYnVnKGBTeW5jIGVuZ2luZSBmZWF0dXJlczogJHtmZWF0dXJlc31gKTtcblxuICAgICAgICBjb25zdCBlbmdpbmVJbmRleE1vZHVsZVNvdXJjZSA9IFBhY2tlckRyaXZlci5fZ2V0RW5naW5lSW5kZXhNb2R1bGVTb3VyY2UodGhpcy5fc3RhdHNRdWVyeSwgZmVhdHVyZXMpO1xuICAgICAgICBmb3IgKGNvbnN0IFssIHRhcmdldF0gb2YgT2JqZWN0LmVudHJpZXModGhpcy5fdGFyZ2V0cykpIHtcbiAgICAgICAgICAgIGlmICh0YXJnZXQucmVzcGVjdFRvRW5naW5lRmVhdHVyZVNldHRpbmcpIHtcbiAgICAgICAgICAgICAgICBhd2FpdCB0YXJnZXQuc2V0RW5naW5lSW5kZXhNb2R1bGVTb3VyY2UoZW5naW5lSW5kZXhNb2R1bGVTb3VyY2UpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBzdGF0aWMgX2dldEVuZ2luZUluZGV4TW9kdWxlU291cmNlKHN0YXRzUXVlcnk6IFN0YXRzUXVlcnksIGZlYXR1cmVzOiBzdHJpbmdbXSkge1xuICAgICAgICBjb25zdCBmZWF0dXJlVW5pdHMgPSBzdGF0c1F1ZXJ5LmdldFVuaXRzT2ZGZWF0dXJlcyhmZWF0dXJlcyk7XG4gICAgICAgIGNvbnN0IGVuZ2luZUluZGV4TW9kdWxlU291cmNlID0gc3RhdHNRdWVyeS5ldmFsdWF0ZUluZGV4TW9kdWxlU291cmNlKFxuICAgICAgICAgICAgZmVhdHVyZVVuaXRzLFxuICAgICAgICAgICAgKGZlYXR1cmVVbml0KSA9PiBgJHtmZWF0dXJlVW5pdE1vZHVsZVByZWZpeH0ke2ZlYXR1cmVVbml0fWAsXG4gICAgICAgICk7XG4gICAgICAgIHJldHVybiBlbmdpbmVJbmRleE1vZHVsZVNvdXJjZTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDlsIYgZGVwc0dyYXBoIOS7jiBmaWxlIOWNj+iurui9rOaIkCBkYiDot6/lvoTljY/orq7jgIJcbiAgICAgKiDlubbkuJTov4fmu6TmjonkuIDkupvlpJbpg6jmqKHlnZfjgIJcbiAgICAgKi9cbiAgICBwcml2YXRlIF90cmFuc2Zvcm1EZXBzR3JhcGgoKSB7XG4gICAgICAgIGlmICghdGhpcy5fbmVlZFVwZGF0ZURlcHNDYWNoZSkge1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG4gICAgICAgIHRoaXMuX25lZWRVcGRhdGVEZXBzQ2FjaGUgPSBmYWxzZTtcbiAgICAgICAgY29uc3QgX2RlcHNHcmFwaDogUmVjb3JkPHN0cmluZywgU2V0PHN0cmluZz4+ID0ge307XG4gICAgICAgIGNvbnN0IF91c2VkR3JhcGg6IFJlY29yZDxzdHJpbmcsIFNldDxzdHJpbmc+PiA9IHt9O1xuICAgICAgICBmb3IgKGNvbnN0IFtzY3JpcHRGaWxlUGF0aCwgZGVwRmlsZVBhdGhzXSBvZiBPYmplY3QuZW50cmllcyh0aGlzLl9kZXBzR3JhcGgpKSB7XG4gICAgICAgICAgICBpZiAoIXNjcmlwdEZpbGVQYXRoLnN0YXJ0c1dpdGgoJ2ZpbGU6Ly8nKSkge1xuICAgICAgICAgICAgICAgIGNvbnRpbnVlO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgY29uc3Qgc2NyaXB0UGF0aCA9IGZpbGVVUkxUb1BhdGgoc2NyaXB0RmlsZVBhdGgpLnJlcGxhY2UoL1xcXFwvZywgJy8nKTtcbiAgICAgICAgICAgIGlmICghX2RlcHNHcmFwaFtzY3JpcHRQYXRoXSkge1xuICAgICAgICAgICAgICAgIF9kZXBzR3JhcGhbc2NyaXB0UGF0aF0gPSBuZXcgU2V0KCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBmb3IgKGNvbnN0IHBhdGggb2YgZGVwRmlsZVBhdGhzKSB7XG4gICAgICAgICAgICAgICAgaWYgKCFwYXRoLnN0YXJ0c1dpdGgoJ2ZpbGU6Ly8nKSkge1xuICAgICAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgY29uc3QgZGVwUGF0aCA9IGZpbGVVUkxUb1BhdGgocGF0aCkucmVwbGFjZSgvXFxcXC9nLCAnLycpO1xuICAgICAgICAgICAgICAgIF9kZXBzR3JhcGhbc2NyaXB0UGF0aF0uYWRkKGRlcFBhdGgpO1xuICAgICAgICAgICAgICAgIGlmICghX3VzZWRHcmFwaFtkZXBQYXRoXSkge1xuICAgICAgICAgICAgICAgICAgICBfdXNlZEdyYXBoW2RlcFBhdGhdID0gbmV3IFNldCgpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBfdXNlZEdyYXBoW2RlcFBhdGhdLmFkZChzY3JpcHRQYXRoKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgICB0aGlzLl91c2VkR3JhcGhDYWNoZSA9IF91c2VkR3JhcGg7XG4gICAgICAgIHRoaXMuX2RlcHNHcmFwaENhY2hlID0gX2RlcHNHcmFwaDtcbiAgICB9XG59XG5cbmNvbnN0IGVuZ2luZUluZGV4TW9kVVJMID0gJ2NjZTovaW50ZXJuYWwveC9jYyc7XG5cbnR5cGUgVGFyZ2V0TmFtZSA9IHN0cmluZztcblxudHlwZSBQcmVkZWZpbmVkVGFyZ2V0TmFtZSA9ICdlZGl0b3InIHwgJ3ByZXZpZXcnO1xuXG5jb25zdCBERUZBVUxUX1BSRVZJRVdfQlJPV1NFUlNfTElTVF9UQVJHRVQgPSAnc3VwcG9ydHMgZXM2LW1vZHVsZSc7XG5cbmNvbnN0IHByZWRlZmluZWRUYXJnZXRzOiBSZWNvcmQ8UHJlZGVmaW5lZFRhcmdldE5hbWUsIFByZWRlZmluZWRUYXJnZXQ+ID0ge1xuICAgIGVkaXRvcjoge1xuICAgICAgICBuYW1lOiAnRWRpdG9yJyxcbiAgICAgICAgYnJvd3NlcnNMaXN0VGFyZ2V0czogZWRpdG9yQnJvd3NlcnNsaXN0UXVlcnksXG4gICAgICAgIHNvdXJjZU1hcHM6ICdpbmxpbmUnLFxuICAgICAgICBpc0VkaXRvcjogdHJ1ZSxcbiAgICB9LFxuICAgIHByZXZpZXc6IHtcbiAgICAgICAgbmFtZTogJ1ByZXZpZXcnLFxuICAgICAgICBzb3VyY2VNYXBzOiB0cnVlLFxuICAgICAgICBicm93c2Vyc0xpc3RUYXJnZXRzOiBERUZBVUxUX1BSRVZJRVdfQlJPV1NFUlNfTElTVF9UQVJHRVQsXG4gICAgfSxcbn0gYXMgY29uc3Q7XG5cbmFzeW5jIGZ1bmN0aW9uIHJlYWRCcm93c2Vyc2xpc3RUYXJnZXQoYnJvd3NlcnNsaXN0cmNQYXRoOiBzdHJpbmcpIHtcbiAgICBsZXQgYnJvd3NlcnNsaXN0cmNTb3VyY2U6IHN0cmluZztcbiAgICB0cnkge1xuICAgICAgICBicm93c2Vyc2xpc3RyY1NvdXJjZSA9IGF3YWl0IGZzLnJlYWRGaWxlKGJyb3dzZXJzbGlzdHJjUGF0aCwgJ3V0ZjgnKTtcbiAgICB9IGNhdGNoIChlcnIpIHtcbiAgICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGNvbnN0IHF1ZXJpZXMgPSBwYXJzZUJyb3dzZXJzbGlzdFF1ZXJpZXMoYnJvd3NlcnNsaXN0cmNTb3VyY2UpO1xuICAgIGlmIChxdWVyaWVzLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgcmV0dXJuIHF1ZXJpZXMuam9pbignIG9yICcpO1xuXG4gICAgZnVuY3Rpb24gcGFyc2VCcm93c2Vyc2xpc3RRdWVyaWVzKHNvdXJjZTogc3RyaW5nKSB7XG4gICAgICAgIGNvbnN0IHF1ZXJpZXM6IHN0cmluZ1tdID0gW107XG4gICAgICAgIGZvciAoY29uc3QgbGluZSBvZiBzb3VyY2Uuc3BsaXQoJ1xcbicpKSB7XG4gICAgICAgICAgICBjb25zdCBpU2hhcnAgPSBsaW5lLmluZGV4T2YoJyMnKTtcbiAgICAgICAgICAgIGNvbnN0IGxpbmVUcmltbWVkID0gKGlTaGFycCA8IDAgPyBsaW5lIDogbGluZS5zdWJzdHIoMCwgaVNoYXJwKSkudHJpbSgpO1xuICAgICAgICAgICAgaWYgKGxpbmVUcmltbWVkLmxlbmd0aCAhPT0gMCkge1xuICAgICAgICAgICAgICAgIHF1ZXJpZXMucHVzaChsaW5lVHJpbW1lZCk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIHF1ZXJpZXM7XG4gICAgfVxufVxuXG5pbnRlcmZhY2UgUHJlZGVmaW5lZFRhcmdldCB7XG4gICAgbmFtZTogc3RyaW5nO1xuICAgIGJyb3dzZXJzTGlzdFRhcmdldHM/OiBNb2RMb09wdGlvbnNbJ3RhcmdldHMnXTtcbiAgICBzb3VyY2VNYXBzPzogYm9vbGVhbiB8ICdpbmxpbmUnO1xuICAgIGlzRWRpdG9yPzogYm9vbGVhbjtcbn1cblxuaW50ZXJmYWNlIEltcG9ydE1hcFdpdGhVUkwge1xuICAgIGpzb246IEltcG9ydE1hcDtcbiAgICB1cmw6IFVSTDtcbn1cblxuLy8g6ICD6JmR5Yiw6L+Z5piv5r2c5Zyo55qE5pS26LS554K577yM6buY6K6k5YWz6Zet5YWl5Y+j6ISa5pys55qE5LyY5YyW5Yqf6IO9XG5jb25zdCBPUFRJTUlaRV9FTlRSWV9TT1VSQ0VfQ09NUElMQVRJT04gPSBmYWxzZTtcblxuY2xhc3MgUGFja1RhcmdldCB7XG4gICAgY29uc3RydWN0b3Iob3B0aW9uczoge1xuICAgICAgICBuYW1lOiBzdHJpbmc7XG4gICAgICAgIG1vZExvOiBNb2RMbztcbiAgICAgICAgc291cmNlTWFwcz86IGJvb2xlYW4gfCAnaW5saW5lJztcbiAgICAgICAgcXVpY2tQYWNrOiBRdWlja1BhY2s7XG4gICAgICAgIHF1aWNrUGFja0xvYWRlckNvbnRleHQ6IFF1aWNrUGFja0xvYWRlckNvbnRleHQ7XG4gICAgICAgIGxvZ2dlcjogTG9nZ2VyO1xuICAgICAgICB0ZW50YXRpdmVQcmVyZXF1aXNpdGVJbXBvcnRzTW9kOiBib29sZWFuO1xuICAgICAgICBlbmdpbmVJbmRleE1vZHVsZToge1xuICAgICAgICAgICAgLyoqXG4gICAgICAgICAgICAgKiBgJ2NjJ2Ag5qih5Z2X55qE5Yid5aeL5YaF5a6544CCXG4gICAgICAgICAgICAgKi9cbiAgICAgICAgICAgIHNvdXJjZTogc3RyaW5nO1xuXG4gICAgICAgICAgICAvKipcbiAgICAgICAgICAgICAqIOi/meS4quebruagh+eahOaYr+WQpueQhuS8mueUqOaIt+eahOW8leaTjuWKn+iDveiuvue9ruOAglxuICAgICAgICAgICAgICog5aaC5p6c5piv77yMYHNldEVuZ2luZUluZGV4TW9kdWxlU291cmNlYCDkuI3kvJrooqvosIPnlKjjgIJcbiAgICAgICAgICAgICAqIOWQpuWIme+8jOW9k+e8lui+keWZqOeahOW8leaTjuWKn+iDveaUueWPmOaXtu+8jGBzZXRFbmdpbmVJbmRleE1vZHVsZVNvdXJjZWAg5Lya6KKr6LCD55So5Lul6YeN5paw6K6+572uIGAnY2MnYCDmqKHlnZfnmoTlhoXlrrnjgIJcbiAgICAgICAgICAgICAqL1xuICAgICAgICAgICAgcmVzcGVjdFRvRmVhdHVyZVNldHRpbmc6IGJvb2xlYW47XG4gICAgICAgIH07XG4gICAgICAgIHVzZXJJbXBvcnRNYXA/OiBJbXBvcnRNYXBXaXRoVVJMO1xuICAgIH0pIHtcbiAgICAgICAgdGhpcy5fbmFtZSA9IG9wdGlvbnMubmFtZTtcbiAgICAgICAgdGhpcy5fbW9kTG8gPSBvcHRpb25zLm1vZExvO1xuICAgICAgICB0aGlzLl9xdWlja1BhY2sgPSBvcHRpb25zLnF1aWNrUGFjaztcbiAgICAgICAgdGhpcy5fcXVpY2tQYWNrTG9hZGVyQ29udGV4dCA9IG9wdGlvbnMucXVpY2tQYWNrTG9hZGVyQ29udGV4dDtcbiAgICAgICAgdGhpcy5fc291cmNlTWFwcyA9IG9wdGlvbnMuc291cmNlTWFwcztcbiAgICAgICAgdGhpcy5fbG9nZ2VyID0gb3B0aW9ucy5sb2dnZXI7XG4gICAgICAgIHRoaXMuX3Jlc3BlY3RUb0ZlYXR1cmVTZXR0aW5nID0gb3B0aW9ucy5lbmdpbmVJbmRleE1vZHVsZS5yZXNwZWN0VG9GZWF0dXJlU2V0dGluZztcbiAgICAgICAgdGhpcy5fdGVudGF0aXZlUHJlcmVxdWlzaXRlSW1wb3J0c01vZCA9IG9wdGlvbnMudGVudGF0aXZlUHJlcmVxdWlzaXRlSW1wb3J0c01vZDtcbiAgICAgICAgdGhpcy5fdXNlckltcG9ydE1hcCA9IG9wdGlvbnMudXNlckltcG9ydE1hcDtcblxuICAgICAgICBjb25zdCBtb2RMbyA9IHRoaXMuX21vZExvO1xuICAgICAgICB0aGlzLl9lbnRyeU1vZCA9IG1vZExvLmFkZE1lbW9yeU1vZHVsZShwcmVyZXF1aXNpdGVJbXBvcnRzTW9kVVJMLFxuICAgICAgICAgICAgKHRoaXMuX3RlbnRhdGl2ZVByZXJlcXVpc2l0ZUltcG9ydHNNb2QgPyBtYWtlVGVudGF0aXZlUHJlcmVxdWlzaXRlSW1wb3J0cyA6IG1ha2VQcmVyZXF1aXNpdGVJbXBvcnRzTW9kKShbXSkpO1xuICAgICAgICB0aGlzLl9lbnRyeU1vZFNvdXJjZSA9IHRoaXMuX2VudHJ5TW9kLnNvdXJjZTtcblxuICAgICAgICB0aGlzLl9lbmdpbmVJbmRleE1vZCA9IG1vZExvLmFkZE1lbW9yeU1vZHVsZShlbmdpbmVJbmRleE1vZFVSTCwgb3B0aW9ucy5lbmdpbmVJbmRleE1vZHVsZS5zb3VyY2UpO1xuXG4gICAgICAgIC8vIEluIGNvbnN0cnVjdG9yLCB0aGVyZSdzIG5vIGJ1aWxkIGluIHByb2dyZXNzLCBzbyB3ZSBjYW4gc2FmZWx5IGNhbGwgc2V0QXNzZXREYXRhYmFzZURvbWFpbnNcbiAgICAgICAgLy8gd2l0aG91dCB3YWl0aW5nLiBXZSB1c2UgYSBzeW5jaHJvbm91cyBpbml0aWFsaXphdGlvbiBtZXRob2QuXG4gICAgICAgIHRoaXMuX3NldEFzc2V0RGF0YWJhc2VEb21haW5zU3luYyhbXSk7XG4gICAgfVxuXG4gICAgZ2V0IHF1aWNrUGFja0xvYWRlckNvbnRleHQoKSB7XG4gICAgICAgIHJldHVybiB0aGlzLl9xdWlja1BhY2tMb2FkZXJDb250ZXh0O1xuICAgIH1cblxuICAgIGdldCByZWFkeSgpIHtcbiAgICAgICAgcmV0dXJuIHRoaXMuX3JlYWR5O1xuICAgIH1cblxuICAgIGdldCByZXNwZWN0VG9FbmdpbmVGZWF0dXJlU2V0dGluZygpIHtcbiAgICAgICAgcmV0dXJuIHRoaXMuX3Jlc3BlY3RUb0ZlYXR1cmVTZXR0aW5nO1xuICAgIH1cblxuICAgIHB1YmxpYyB1cGRhdGVEYkluZm9zKGRiSW5mb3M6IERCSW5mb1tdKSB7XG4gICAgICAgIHRoaXMuX2RiSW5mb3MgPSBkYkluZm9zO1xuICAgIH1cblxuICAgIHB1YmxpYyBhc3luYyBidWlsZCgpOiBQcm9taXNlPEJ1aWxkUmVzdWx0PiB7XG4gICAgICAgIC8vIOWmguaenOato+WcqOaehOW7uu+8jOi/lOWbnuWQjOS4gOS4qiBQcm9taXNl77yM6YG/5YWN5bm25Y+R5omn6KGMXG4gICAgICAgIGlmICh0aGlzLl9idWlsZFByb21pc2UpIHtcbiAgICAgICAgICAgIHRoaXMuX2xvZ2dlci5kZWJ1ZyhgVGFyZ2V0KCR7dGhpcy5fbmFtZX0pIGJ1aWxkIGFscmVhZHkgaW4gcHJvZ3Jlc3MsIHdhaXRpbmcgZm9yIGV4aXN0aW5nIGJ1aWxkLi4uYCk7XG4gICAgICAgICAgICByZXR1cm4gdGhpcy5fYnVpbGRQcm9taXNlO1xuICAgICAgICB9XG5cbiAgICAgICAgLy8g5byA5aeL5paw55qE5p6E5bu6XG4gICAgICAgIHRoaXMuX2J1aWxkU3RhcnRlZCA9IHRydWU7XG4gICAgICAgIGNvbnN0IHRhcmdldE5hbWUgPSB0aGlzLl9uYW1lO1xuXG4gICAgICAgIC8vIOWIm+W7uuaehOW7uiBQcm9taXNlXG4gICAgICAgIHRoaXMuX2J1aWxkUHJvbWlzZSA9IHRoaXMuX2V4ZWN1dGVCdWlsZCh0YXJnZXROYW1lKTtcblxuICAgICAgICB0cnkge1xuICAgICAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgdGhpcy5fYnVpbGRQcm9taXNlO1xuICAgICAgICAgICAgcmV0dXJuIHJlc3VsdDtcbiAgICAgICAgfSBmaW5hbGx5IHtcbiAgICAgICAgICAgIC8vIOaehOW7uuWujOaIkOWQjua4hemZpCBQcm9taXNl77yM5YWB6K645LiL5qyh5p6E5bu6XG4gICAgICAgICAgICB0aGlzLl9idWlsZFByb21pc2UgPSBudWxsO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBhc3luYyBfZXhlY3V0ZUJ1aWxkKHRhcmdldE5hbWU6IHN0cmluZyk6IFByb21pc2U8QnVpbGRSZXN1bHQ+IHtcbiAgICAgICAgLy8g5Y+R6YCB5byA5aeL57yW6K+R5raI5oGvXG4gICAgICAgIGV2ZW50RW1pdHRlci5lbWl0KCdwYWNrLWJ1aWxkLXN0YXJ0JywgdGFyZ2V0TmFtZSk7XG5cbiAgICAgICAgdGhpcy5fbG9nZ2VyLmRlYnVnKGBUYXJnZXQoJHt0YXJnZXROYW1lfSkgYnVpbGQgc3RhcnRlZC5gKTtcblxuICAgICAgICBsZXQgYnVpbGRSZXN1bHQ6IEJ1aWxkUmVzdWx0ID0ge307XG4gICAgICAgIGNvbnN0IHQxID0gcGVyZm9ybWFuY2Uubm93KCk7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBidWlsZFJlc3VsdCA9IGF3YWl0IHRoaXMuX2J1aWxkKCk7XG4gICAgICAgIH0gY2F0Y2ggKGVycjogYW55KSB7XG4gICAgICAgICAgICB0aGlzLl9sb2dnZXIuZXJyb3IoYCR7ZXJyfSwgc3RhY2s6ICR7ZXJyLnN0YWNrfWApO1xuICAgICAgICAgICAgYnVpbGRSZXN1bHQuZXJyID0gZXJyO1xuICAgICAgICB9IGZpbmFsbHkge1xuICAgICAgICAgICAgdGhpcy5fZmlyc3RCdWlsZCA9IGZhbHNlO1xuICAgICAgICAgICAgY29uc3QgdDIgPSBwZXJmb3JtYW5jZS5ub3coKTtcbiAgICAgICAgICAgIHRoaXMuX2xvZ2dlci5kZWJ1ZyhgVGFyZ2V0KCR7dGFyZ2V0TmFtZX0pIGVuZHMgd2l0aCBjb3N0ICR7dDIgLSB0MX1tcy5gKTtcblxuICAgICAgICAgICAgdGhpcy5fcmVhZHkgPSB0cnVlO1xuXG4gICAgICAgICAgICAvLyDlj5HpgIHnvJbor5HlrozmiJDmtojmga9cbiAgICAgICAgICAgIGV2ZW50RW1pdHRlci5lbWl0KCdwYWNrLWJ1aWxkLWVuZCcsIHRhcmdldE5hbWUpO1xuXG4gICAgICAgICAgICB0aGlzLl9idWlsZFN0YXJ0ZWQgPSBmYWxzZTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiBidWlsZFJlc3VsdDtcbiAgICB9XG5cbiAgICBkZWxldGVDYWNoZUZpbGUoZmlsZVBhdGg6IHN0cmluZykge1xuICAgICAgICBjb25zdCBtb2RzID0gdGhpcy5fcHJlcmVxdWlzaXRlQXNzZXRNb2RzO1xuICAgICAgICBpZiAoZmlsZVBhdGggJiYgbW9kcy5zaXplKSB7XG4gICAgICAgICAgICBtb2RzLmRlbGV0ZShmaWxlUGF0aCk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICBwcml2YXRlIGFzeW5jIF9idWlsZCgpOiBQcm9taXNlPEJ1aWxkUmVzdWx0PiB7XG4gICAgICAgIGNvbnN0IHByZXJlcXVpc2l0ZUFzc2V0TW9kcyA9IGF3YWl0IHRoaXMuX2dldFByZXJlcXVpc2l0ZUFzc2V0TW9kc1dpdGhGaWx0ZXIoKTtcbiAgICAgICAgY29uc3QgYnVpbGRFbnRyaWVzID0gW1xuICAgICAgICAgICAgZW5naW5lSW5kZXhNb2RVUkwsXG4gICAgICAgICAgICBwcmVyZXF1aXNpdGVJbXBvcnRzTW9kVVJMLFxuICAgICAgICAgICAgLi4ucHJlcmVxdWlzaXRlQXNzZXRNb2RzLFxuICAgICAgICBdO1xuICAgICAgICBjb25zdCBjbGVhblJlc29sdXRpb24gPSB0aGlzLl9jbGVhblJlc29sdXRpb25OZXh0VGltZTtcbiAgICAgICAgaWYgKGNsZWFuUmVzb2x1dGlvbikge1xuICAgICAgICAgICAgdGhpcy5fY2xlYW5SZXNvbHV0aW9uTmV4dFRpbWUgPSBmYWxzZTtcbiAgICAgICAgfVxuICAgICAgICBpZiAoY2xlYW5SZXNvbHV0aW9uKSB7XG4gICAgICAgICAgICBjb25zb2xlLmRlYnVnKCdUaGlzIGJ1aWxkIHdpbGwgcGVyZm9ybSBhIGNsZWFuIG1vZHVsZSByZXNvbHV0aW9uLicpO1xuICAgICAgICB9XG4gICAgICAgIGxldCBidWlsZFJlc3VsdDogQnVpbGRSZXN1bHQgPSB7fTtcbiAgICAgICAgYXdhaXQgd3JhcFRvU2V0SW1tZWRpYXRlUXVldWUodGhpcywgYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgYnVpbGRSZXN1bHQgPSBhd2FpdCB0aGlzLl9xdWlja1BhY2suYnVpbGQoYnVpbGRFbnRyaWVzLCB7XG4gICAgICAgICAgICAgICAgcmV0cnlSZXNvbHV0aW9uT25VbmNoYW5nZWRNb2R1bGU6IHRoaXMuX2ZpcnN0QnVpbGQsXG4gICAgICAgICAgICAgICAgY2xlYW5SZXNvbHV0aW9uOiBjbGVhblJlc29sdXRpb24sXG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfSk7XG5cbiAgICAgICAgcmV0dXJuIGJ1aWxkUmVzdWx0O1xuXG4gICAgfVxuXG4gICAgcHVibGljIGFzeW5jIGNsZWFyQ2FjaGUoKSB7XG4gICAgICAgIHRoaXMuX3F1aWNrUGFjay5jbGVhcigpO1xuICAgICAgICB0aGlzLl9maXJzdEJ1aWxkID0gdHJ1ZTtcbiAgICB9XG5cbiAgICBwdWJsaWMgYXN5bmMgYXBwbHlBc3NldENoYW5nZXMoY2hhbmdlczogcmVhZG9ubHkgQXNzZXRDaGFuZ2VbXSkge1xuICAgICAgICAvLyDlpoLmnpzmraPlnKjmnoTlu7rvvIznrYnlvoXmnoTlu7rlrozmiJBcbiAgICAgICAgaWYgKHRoaXMuX2J1aWxkUHJvbWlzZSkge1xuICAgICAgICAgICAgdGhpcy5fbG9nZ2VyLmRlYnVnKGBUYXJnZXQoJHt0aGlzLl9uYW1lfSkgYnVpbGQgaW4gcHJvZ3Jlc3MsIHdhaXRpbmcgYmVmb3JlIGFwcGx5aW5nIGFzc2V0IGNoYW5nZXMuLi5gKTtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMuX2J1aWxkUHJvbWlzZTtcbiAgICAgICAgfVxuICAgICAgICB0aGlzLl9lbnN1cmVJZGxlKCk7XG4gICAgICAgIGZvciAoY29uc3QgY2hhbmdlIG9mIGNoYW5nZXMpIHtcbiAgICAgICAgICAgIGNvbnN0IHV1aWQgPSBjaGFuZ2UudXVpZDtcbiAgICAgICAgICAgIC8vIE5vdGU6IFwibW9kaWZpZWRcIiBkaXJlY3RpdmUgaXMgZGVjb21wb3NlZCBhcyBcInJlbW92ZVwiIGFuZCBcImFkZFwiLlxuICAgICAgICAgICAgaWYgKGNoYW5nZS50eXBlID09PSBBc3NldEFjdGlvbkVudW0uY2hhbmdlIHx8XG4gICAgICAgICAgICAgICAgY2hhbmdlLnR5cGUgPT09IEFzc2V0QWN0aW9uRW51bS5kZWxldGUpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBvbGRVUkwgPSB0aGlzLl91dWlkVVJMTWFwLmdldCh1dWlkKTtcbiAgICAgICAgICAgICAgICBpZiAoIW9sZFVSTCkge1xuICAgICAgICAgICAgICAgICAgICAvLyBBcyBvZiBub3csIHdlIHJlY2VpdmUgYW4gYXNzZXQgbW9kaWZ5aW5nIG9yIGNoYW5naW5nIGRpcmVjdGl2ZVxuICAgICAgICAgICAgICAgICAgICAvLyBidXQgdGhlIGFzc2V0IHdhcyBub3QgcHJvY2Vzc2VkIGJ5IHVzIGJlZm9yZS5cbiAgICAgICAgICAgICAgICAgICAgLy8gVGhpcyBob3dldmVyIGNhbiBvbmx5IGhhcHBlbiB3aGVuOlxuICAgICAgICAgICAgICAgICAgICAvLyAtIHRoZSBhc3NldCBpcyByZW1vdmVkLCBhbmQgaXQncyBhbiBwbHVnaW4gc2NyaXB0O1xuICAgICAgICAgICAgICAgICAgICAvLyAtIHRoZSBhc3NldCBpcyBtb2RpZmllZCBmcm9tIHBsdWdpbiBzY3JpcHQgdG8gbm9uLXBsdWdpbi1zY3JpcHQuXG4gICAgICAgICAgICAgICAgICAgIC8vIE90aGVyd2lzZSwgc29tZXRoaW5nIHdlbnQgd3JvbmcuXG4gICAgICAgICAgICAgICAgICAgIC8vIEJ1dCB3ZSBjb3VsZCBub3QgZGlzdGluZ3Vpc2ggdGhlIHNlY29uZCByZWFzb24gZnJvbVxuICAgICAgICAgICAgICAgICAgICAvLyBcInJlY2VpdmVkIGFuIGVycm9yIGFzc2V0IGNoYW5nZSBkaXJlY3RpdmVcIlxuICAgICAgICAgICAgICAgICAgICAvLyBzaW5jZSB3ZSBkb24ndCBrbm93IHRoZSBhc3NldCdzIHByZXZpb3VzIHN0YXR1cy4gU28gd2UgY2hvb3NlIHRvIHNraXAgdGhpcyBjaGVjay5cbiAgICAgICAgICAgICAgICAgICAgLy8gdGhpcy5fbG9nZ2VyLndhcm4oYFVuZXhwZWN0ZWQ6ICR7dXVpZH0gaXMgbm90IGluIHJlZ2lzdHJ5LmApO1xuICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMuX3V1aWRVUkxNYXAuZGVsZXRlKHV1aWQpO1xuICAgICAgICAgICAgICAgICAgICB0aGlzLl9tb2RMby51bnNldFVVSUQob2xkVVJMKTtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgZGVsZXRlZCA9IHRoaXMuX3ByZXJlcXVpc2l0ZUFzc2V0TW9kcy5kZWxldGUob2xkVVJMKTtcbiAgICAgICAgICAgICAgICAgICAgaWYgKCFkZWxldGVkKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICB0aGlzLl9sb2dnZXIud2FybihgVW5leHBlY3RlZDogJHtvbGRVUkx9IGlzIG5vdCBpbiByZWdpc3RyeS5gKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGlmIChjaGFuZ2UudHlwZSA9PT0gQXNzZXRBY3Rpb25FbnVtLmNoYW5nZSB8fFxuICAgICAgICAgICAgICAgIGNoYW5nZS50eXBlID09PSBBc3NldEFjdGlvbkVudW0uYWRkKSB7XG4gICAgICAgICAgICAgICAgaWYgKGNoYW5nZS5pc1BsdWdpblNjcmlwdCkge1xuICAgICAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgY29uc3QgeyBocmVmOiB1cmwgfSA9IGNoYW5nZS51cmw7XG4gICAgICAgICAgICAgICAgdGhpcy5fdXVpZFVSTE1hcC5zZXQodXVpZCwgdXJsKTtcbiAgICAgICAgICAgICAgICB0aGlzLl9tb2RMby5zZXRVVUlEKHVybCwgdXVpZCk7XG4gICAgICAgICAgICAgICAgdGhpcy5fcHJlcmVxdWlzaXRlQXNzZXRNb2RzLmFkZCh1cmwpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gVXBkYXRlIHRoZSBpbXBvcnQgbWFpbiBtb2R1bGVcbiAgICAgICAgY29uc3QgcHJlcmVxdWlzaXRlSW1wb3J0cyA9IGF3YWl0IHRoaXMuX2dldFByZXJlcXVpc2l0ZUFzc2V0TW9kc1dpdGhGaWx0ZXIoKTtcbiAgICAgICAgY29uc3Qgc291cmNlID0gKHRoaXMuX3RlbnRhdGl2ZVByZXJlcXVpc2l0ZUltcG9ydHNNb2QgPyBtYWtlVGVudGF0aXZlUHJlcmVxdWlzaXRlSW1wb3J0cyA6IG1ha2VQcmVyZXF1aXNpdGVJbXBvcnRzTW9kKShwcmVyZXF1aXNpdGVJbXBvcnRzKTtcblxuICAgICAgICBjb25zb2xlLnRpbWUoJ3VwZGF0ZSBlbnRyeSBtb2QnKTtcbiAgICAgICAgaWYgKE9QVElNSVpFX0VOVFJZX1NPVVJDRV9DT01QSUxBVElPTikge1xuICAgICAgICAgICAgLy8g5rOo5oSP77yaLnNvdXJjZSDmmK/kuIDkuKogc2V0dGVy77yM5YW25YaF6YOo5Lya5pu05pawIHRpbWVzdGFtcO+8jOWvvOiHtOavj+asoemDvemHjeaWsOe8luivkeWFpeWPo+aWh+S7tu+8jOWmguaenOmhueebruavlOi+g+Wkp++8jOWFpeWPo+aWh+S7tueahOe8luivkeS8mumdnuW4uOiAl+aXtuOAglxuICAgICAgICAgICAgLy8g6L+Z6YeM5LyY5YyW77yM5Y+q5pyJ5Zyo5pyJ5beu5byC55qE5oOF5Ya15LiL5omN5Y675pu05pawIHNvdXJjZVxuICAgICAgICAgICAgaWYgKHRoaXMuX2VudHJ5TW9kU291cmNlLmxlbmd0aCAhPT0gc291cmNlLmxlbmd0aCB8fCB0aGlzLl9lbnRyeU1vZFNvdXJjZSAhPT0gc291cmNlKSB7XG4gICAgICAgICAgICAgICAgdGhpcy5fZW50cnlNb2RTb3VyY2UgPSB0aGlzLl9lbnRyeU1vZC5zb3VyY2UgPSBzb3VyY2U7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAvLyDml6fnmoTpgLvovpHmmK/mr4/mrKHku7vmhI/ohJrmnKzlj5jljJbvvIzpg73ph43mlrDorr7nva7lhaXlj6Mgc291cmNl77yM5a+55aSn6aG555uu5b2x5ZON5q+U6L6D5aSnXG4gICAgICAgICAgICB0aGlzLl9lbnRyeU1vZFNvdXJjZSA9IHRoaXMuX2VudHJ5TW9kLnNvdXJjZSA9IHNvdXJjZTtcbiAgICAgICAgfVxuICAgICAgICBjb25zb2xlLnRpbWVFbmQoJ3VwZGF0ZSBlbnRyeSBtb2QnKTtcbiAgICB9XG5cbiAgICBwdWJsaWMgYXN5bmMgc2V0RW5naW5lSW5kZXhNb2R1bGVTb3VyY2Uoc291cmNlOiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICAgICAgLy8g5aaC5p6c5q2j5Zyo5p6E5bu677yM562J5b6F5p6E5bu65a6M5oiQXG4gICAgICAgIGlmICh0aGlzLl9idWlsZFByb21pc2UpIHtcbiAgICAgICAgICAgIHRoaXMuX2xvZ2dlci5kZWJ1ZyhgVGFyZ2V0KCR7dGhpcy5fbmFtZX0pIGJ1aWxkIGluIHByb2dyZXNzLCB3YWl0aW5nIGJlZm9yZSBzZXR0aW5nIGVuZ2luZSBpbmRleCBtb2R1bGUgc291cmNlLi4uYCk7XG4gICAgICAgICAgICBhd2FpdCB0aGlzLl9idWlsZFByb21pc2U7XG4gICAgICAgIH1cbiAgICAgICAgdGhpcy5fZW5zdXJlSWRsZSgpO1xuICAgICAgICB0aGlzLl9lbmdpbmVJbmRleE1vZC5zb3VyY2UgPSBzb3VyY2U7XG4gICAgfVxuXG4gICAgcHVibGljIGFzeW5jIHNldEFzc2V0RGF0YWJhc2VEb21haW5zKGFzc2V0RGF0YWJhc2VEb21haW5zOiBBc3NldERhdGFiYXNlRG9tYWluW10pOiBQcm9taXNlPHZvaWQ+IHtcbiAgICAgICAgLy8g5aaC5p6c5q2j5Zyo5p6E5bu677yM562J5b6F5p6E5bu65a6M5oiQXG4gICAgICAgIGlmICh0aGlzLl9idWlsZFByb21pc2UpIHtcbiAgICAgICAgICAgIHRoaXMuX2xvZ2dlci5kZWJ1ZyhgVGFyZ2V0KCR7dGhpcy5fbmFtZX0pIGJ1aWxkIGluIHByb2dyZXNzLCB3YWl0aW5nIGJlZm9yZSBzZXR0aW5nIGFzc2V0IGRhdGFiYXNlIGRvbWFpbnMuLi5gKTtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMuX2J1aWxkUHJvbWlzZTtcbiAgICAgICAgfVxuICAgICAgICB0aGlzLl9lbnN1cmVJZGxlKCk7XG4gICAgICAgIHRoaXMuX3NldEFzc2V0RGF0YWJhc2VEb21haW5zU3luYyhhc3NldERhdGFiYXNlRG9tYWlucyk7XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBfc2V0QXNzZXREYXRhYmFzZURvbWFpbnNTeW5jKGFzc2V0RGF0YWJhc2VEb21haW5zOiBBc3NldERhdGFiYXNlRG9tYWluW10pOiB2b2lkIHtcbiAgICAgICAgY29uc3QgeyBfdXNlckltcG9ydE1hcDogdXNlckltcG9ydE1hcCB9ID0gdGhpcztcblxuICAgICAgICBjb25zdCBpbXBvcnRNYXA6IEltcG9ydE1hcCA9IHt9O1xuICAgICAgICBjb25zdCBpbXBvcnRNYXBVUkwgPSB1c2VySW1wb3J0TWFwID8gdXNlckltcG9ydE1hcC51cmwgOiBuZXcgVVJMKCdmb286L2JhcicpO1xuXG4gICAgICAgIC8vIEludGVncmF0ZXMgYnVpbHRpbiBtYXBwaW5ncywgc2luY2UgYWxsIG9mIGJ1aWx0aW4gbWFwcGluZ3MgYXJlIGFic29sdXRlLCB3ZSBkbyBub3QgbmVlZCBwYXJzZS5cbiAgICAgICAgaW1wb3J0TWFwLmltcG9ydHMgPSB7fTtcbiAgICAgICAgaW1wb3J0TWFwLmltcG9ydHNbJ2NjJ10gPSBlbmdpbmVJbmRleE1vZFVSTDtcbiAgICAgICAgY29uc3QgYXNzZXRQcmVmaXhlczogc3RyaW5nW10gPSBbXTtcbiAgICAgICAgZm9yIChjb25zdCBhc3NldERhdGFiYXNlRG9tYWluIG9mIGFzc2V0RGF0YWJhc2VEb21haW5zKSB7XG4gICAgICAgICAgICBjb25zdCBhc3NldERpclVSTCA9IHBhdGhUb0ZpbGVVUkwocHMuam9pbihhc3NldERhdGFiYXNlRG9tYWluLnBoeXNpY2FsLCBwcy5qb2luKHBzLnNlcCkpKS5ocmVmO1xuICAgICAgICAgICAgaW1wb3J0TWFwLmltcG9ydHNbYXNzZXREYXRhYmFzZURvbWFpbi5yb290LmhyZWZdID0gYXNzZXREaXJVUkw7XG4gICAgICAgICAgICBhc3NldFByZWZpeGVzLnB1c2goYXNzZXREaXJVUkwpO1xuICAgICAgICB9XG5cbiAgICAgICAgaWYgKHVzZXJJbXBvcnRNYXApIHtcbiAgICAgICAgICAgIGlmICh1c2VySW1wb3J0TWFwLmpzb24uaW1wb3J0cykge1xuICAgICAgICAgICAgICAgIGltcG9ydE1hcC5pbXBvcnRzID0ge1xuICAgICAgICAgICAgICAgICAgICAuLi5pbXBvcnRNYXAuaW1wb3J0cyxcbiAgICAgICAgICAgICAgICAgICAgLi4udXNlckltcG9ydE1hcC5qc29uLmltcG9ydHMsXG4gICAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGlmICh1c2VySW1wb3J0TWFwLmpzb24uc2NvcGVzKSB7XG4gICAgICAgICAgICAgICAgZm9yIChjb25zdCBbc2NvcGVSZXAsIHNwZWNpZmllck1hcF0gb2YgT2JqZWN0LmVudHJpZXModXNlckltcG9ydE1hcC5qc29uLnNjb3BlcykpIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3Qgc2NvcGVzID0gaW1wb3J0TWFwLnNjb3BlcyA/Pz0ge307XG4gICAgICAgICAgICAgICAgICAgIHNjb3Blc1tzY29wZVJlcF0gPSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAuLi4oc2NvcGVzW3Njb3BlUmVwXSA/PyB7fSksXG4gICAgICAgICAgICAgICAgICAgICAgICAuLi5zcGVjaWZpZXJNYXAsXG4gICAgICAgICAgICAgICAgICAgIH07XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5fbG9nZ2VyLmRlYnVnKFxuICAgICAgICAgICAgYE91ciBpbXBvcnQgbWFwKCR7aW1wb3J0TWFwVVJMfSk6ICR7SlNPTi5zdHJpbmdpZnkoaW1wb3J0TWFwLCB1bmRlZmluZWQsIDIpfWAsXG4gICAgICAgICk7XG5cbiAgICAgICAgdGhpcy5fbW9kTG8uc2V0SW1wb3J0TWFwKGltcG9ydE1hcCwgaW1wb3J0TWFwVVJMKTtcbiAgICAgICAgdGhpcy5fbW9kTG8uc2V0QXNzZXRQcmVmaXhlcyhhc3NldFByZWZpeGVzKTtcblxuICAgICAgICB0aGlzLl9jbGVhblJlc29sdXRpb25OZXh0VGltZSA9IHRydWU7XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBfZGJJbmZvczogREJJbmZvW10gPSBbXTtcbiAgICBwcml2YXRlIF9idWlsZFN0YXJ0ZWQgPSBmYWxzZTtcbiAgICBwcml2YXRlIF9idWlsZFByb21pc2U6IFByb21pc2U8QnVpbGRSZXN1bHQ+IHwgbnVsbCA9IG51bGw7XG4gICAgcHJpdmF0ZSBfcmVhZHkgPSBmYWxzZTtcbiAgICBwcml2YXRlIF9uYW1lOiBzdHJpbmc7XG4gICAgcHJpdmF0ZSBfZW5naW5lSW5kZXhNb2Q6IE1lbW9yeU1vZHVsZTtcbiAgICBwcml2YXRlIF9lbnRyeU1vZDogTWVtb3J5TW9kdWxlO1xuICAgIHByaXZhdGUgX2VudHJ5TW9kU291cmNlID0gJyc7XG4gICAgcHJpdmF0ZSBfbW9kTG86IE1vZExvO1xuICAgIHByaXZhdGUgX3NvdXJjZU1hcHM/OiBib29sZWFuIHwgJ2lubGluZSc7XG4gICAgcHJpdmF0ZSBfcXVpY2tQYWNrOiBRdWlja1BhY2s7XG4gICAgcHJpdmF0ZSBfcXVpY2tQYWNrTG9hZGVyQ29udGV4dDogUXVpY2tQYWNrTG9hZGVyQ29udGV4dDtcbiAgICBwcml2YXRlIF9wcmVyZXF1aXNpdGVBc3NldE1vZHM6IFNldDxzdHJpbmc+ID0gbmV3IFNldCgpO1xuICAgIHByaXZhdGUgX3V1aWRVUkxNYXA6IE1hcDxzdHJpbmcsIHN0cmluZz4gPSBuZXcgTWFwKCk7XG4gICAgcHJpdmF0ZSBfbG9nZ2VyOiBMb2dnZXI7XG4gICAgcHJpdmF0ZSBfZmlyc3RCdWlsZCA9IHRydWU7XG4gICAgcHJpdmF0ZSBfY2xlYW5SZXNvbHV0aW9uTmV4dFRpbWUgPSB0cnVlO1xuICAgIHByaXZhdGUgX3Jlc3BlY3RUb0ZlYXR1cmVTZXR0aW5nOiBib29sZWFuO1xuICAgIHByaXZhdGUgX3RlbnRhdGl2ZVByZXJlcXVpc2l0ZUltcG9ydHNNb2Q6IGJvb2xlYW47XG4gICAgcHJpdmF0ZSBfdXNlckltcG9ydE1hcDogSW1wb3J0TWFwV2l0aFVSTCB8IHVuZGVmaW5lZDtcblxuICAgIHByaXZhdGUgYXN5bmMgX2dldFByZXJlcXVpc2l0ZUFzc2V0TW9kc1dpdGhGaWx0ZXIoKSB7XG4gICAgICAgIGxldCBwcmVyZXF1aXNpdGVBc3NldE1vZHMgPSBBcnJheS5mcm9tKHRoaXMuX3ByZXJlcXVpc2l0ZUFzc2V0TW9kcykuc29ydCgpO1xuICAgICAgICBpZiAodXNlRWRpdG9yRm9sZGVyRmVhdHVyZSAmJiB0aGlzLl9uYW1lICE9PSAnZWRpdG9yJykge1xuICAgICAgICAgICAgLy8gcHJldmlldyDnvJbor5HpnIDopoHliZTpmaQgRWRpdG9yIOebruW9leS4i+eahOiEmuacrFxuICAgICAgICAgICAgY29uc3QgZWRpdG9yUGF0dGVybnMgPSBhd2FpdCBnZXRFZGl0b3JQYXR0ZXJucyh0aGlzLl9kYkluZm9zKTtcbiAgICAgICAgICAgIHByZXJlcXVpc2l0ZUFzc2V0TW9kcyA9IEFycmF5LmZyb20ocHJlcmVxdWlzaXRlQXNzZXRNb2RzKS5maWx0ZXIobW9kcyA9PiB7XG4gICAgICAgICAgICAgICAgY29uc3QgZmlsZVBhdGggPSBtb2RzLnN0YXJ0c1dpdGgoJ2ZpbGU6JykgPyBmaWxlVVJMVG9QYXRoKG1vZHMpIDogbW9kcztcbiAgICAgICAgICAgICAgICByZXR1cm4gIWVkaXRvclBhdHRlcm5zLnNvbWUocGF0dGVybiA9PiBtaW5pbWF0Y2goZmlsZVBhdGgsIHBhdHRlcm4pKTtcbiAgICAgICAgICAgIH0pO1xuICAgICAgICB9XG4gICAgICAgIHJldHVybiBwcmVyZXF1aXNpdGVBc3NldE1vZHM7XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBfZW5zdXJlSWRsZSgpIHtcbiAgICAgICAgYXNzZXJ0cyghdGhpcy5fYnVpbGRTdGFydGVkLCAnQnVpbGQgaXMgaW4gcHJvZ3Jlc3MsIGJ1dCBhIHN0YXR1cyBjaGFuZ2UgcmVxdWVzdCBpcyBmaWxlZCcpO1xuICAgIH1cbn1cblxuaW50ZXJmYWNlIEluY3JlbWVudGFsUmVjb3JkIHtcbiAgICB2ZXJzaW9uOiBzdHJpbmc7XG4gICAgY29uZmlnOiB7XG4gICAgICAgIHByZXZpZXdUYXJnZXQ/OiBzdHJpbmc7XG4gICAgfSAmIFNoYXJlZFNldHRpbmdzO1xufVxuXG5mdW5jdGlvbiBtYXRjaE9iamVjdChsaHM6IHVua25vd24sIHJoczogdW5rbm93bikge1xuICAgIHJldHVybiBtYXRjaExocyhsaHMsIHJocyk7XG5cbiAgICBmdW5jdGlvbiBtYXRjaExocyhsaHM6IHVua25vd24sIHJoczogdW5rbm93bik6IGJvb2xlYW4ge1xuICAgICAgICBpZiAoQXJyYXkuaXNBcnJheShsaHMpKSB7XG4gICAgICAgICAgICByZXR1cm4gQXJyYXkuaXNBcnJheShyaHMpICYmIGxocy5sZW5ndGggPT09IHJocy5sZW5ndGggJiZcbiAgICAgICAgICAgICAgICBsaHMuZXZlcnkoKHYsIGkpID0+IG1hdGNoTGhzKHYsIHJoc1tpXSkpO1xuICAgICAgICB9IGVsc2UgaWYgKHR5cGVvZiBsaHMgPT09ICdvYmplY3QnICYmIGxocyAhPT0gbnVsbCkge1xuICAgICAgICAgICAgcmV0dXJuIHR5cGVvZiByaHMgPT09ICdvYmplY3QnXG4gICAgICAgICAgICAgICAgJiYgcmhzICE9PSBudWxsXG4gICAgICAgICAgICAgICAgJiYgT2JqZWN0LmtleXMobGhzKS5ldmVyeSgoa2V5KSA9PiBtYXRjaExocygobGhzIGFzIGFueSlba2V5XSwgKHJocyBhcyBhbnkpW2tleV0pKTtcbiAgICAgICAgfSBlbHNlIGlmIChsaHMgPT09IG51bGwpIHtcbiAgICAgICAgICAgIHJldHVybiByaHMgPT09IG51bGw7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICByZXR1cm4gbGhzID09PSByaHM7XG4gICAgICAgIH1cbiAgICB9XG59XG4iXX0=