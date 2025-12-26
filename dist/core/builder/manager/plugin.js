"use strict";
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
exports.pluginManager = exports.PluginManager = void 0;
const events_1 = __importDefault(require("events"));
const path_1 = require("path");
const common_options_validator_1 = require("../share/common-options-validator");
const platforms_options_1 = require("../share/platforms-options");
const validator_manager_1 = require("../share/validator-manager");
const utils_1 = require("../share/utils");
const utils_2 = __importDefault(require("../../base/utils"));
const i18n_1 = __importDefault(require("../../base/i18n"));
const lodash_1 = __importDefault(require("lodash"));
const texture_compress_1 = require("../share/texture-compress");
const console_1 = require("../../base/console");
const builder_config_1 = __importStar(require("../share/builder-config"));
const global_1 = require("../../../global");
const fs_1 = require("fs");
const utils_3 = __importDefault(require("../../base/utils"));
const fs_extra_1 = require("fs-extra");
// 对外支持的对外公开的资源处理方法汇总
const CustomAssetHandlerTypes = ['compressTextures'];
const pluginRoots = [
    (0, path_1.join)(__dirname, '../platforms'),
    (0, path_1.join)(global_1.GlobalPaths.workspace, 'packages/platforms'),
];
function getRegisterInfo(root, dirName) {
    const packageJSONPath = (0, path_1.join)(root, 'package.json');
    if ((0, fs_1.existsSync)(packageJSONPath)) {
        const packageJSON = require(packageJSONPath);
        const builder = packageJSON.contributes.builder;
        if (!builder.register) {
            return null;
        }
        return {
            platform: builder.platform,
            hooks: builder.hooks ? (0, path_1.join)(root, builder.hooks) : undefined,
            config: require((0, path_1.join)(root, builder.config)).default,
            path: root,
            type: 'register',
        };
    }
    if (utils_3.default.Path.contains(global_1.GlobalPaths.workspace, root)) {
        if (platforms_options_1.PLATFORMS.includes(dirName)) {
            return {
                platform: (0, path_1.basename)(root),
                path: root,
                config: require((0, path_1.join)(root, 'config')).default,
                hooks: (0, path_1.join)(root, 'hooks'),
                type: 'register',
            };
        }
        return null;
    }
    throw new Error(`Can not find package.json in root: ${root}`);
}
async function scanPluginRoot(root) {
    const dirNames = (0, fs_1.readdirSync)(root);
    const res = [];
    for (const dirName of dirNames) {
        try {
            const registerInfo = await getRegisterInfo((0, path_1.join)(root, dirName), dirName);
            registerInfo && res.push(registerInfo);
        }
        catch (error) {
            console.error(error);
            console.error(`Register platform package failed in root: ${root}`);
        }
    }
    return res;
}
class PluginManager extends events_1.default {
    // 平台选项信息
    bundleConfigs = {};
    commonOptionConfig = {};
    pkgOptionConfigs = {};
    platformConfig = {};
    buildTemplateConfigMap = {};
    configMap; // 存储注入进来的 config
    // 存储注册进来的，带有 hooks 的插件路径，[pkgName][platform]: hooks
    builderPathsMap = {};
    customBuildStagesMap = {};
    customBuildStages;
    // 存储注册进来的，带有 assetHandlers 配置的一些方法 [ICustomAssetHandlerType][pkgName]: Function
    assetHandlers = {};
    // 存储插件优先级（TODO 目前优先级记录在 config 内，针对不同平台可能有不同的优先级）
    pkgPriorities = {};
    // 记录已注册的插件名称
    packageRegisterInfo = new Map();
    platformRegisterInfoPool = new Map();
    constructor() {
        super();
        const compsMap = {};
        this.pkgOptionConfigs = compsMap;
        this.configMap = JSON.parse(JSON.stringify(compsMap));
        this.customBuildStages = JSON.parse(JSON.stringify(compsMap));
        CustomAssetHandlerTypes.forEach((handlerName) => {
            this.assetHandlers[handlerName] = {};
        });
    }
    async init() {
        for (const root of pluginRoots) {
            if (!(0, fs_1.existsSync)(root)) {
                continue;
            }
            const infos = await scanPluginRoot(root);
            for (const info of infos) {
                this.platformRegisterInfoPool.set(info.platform, info);
            }
        }
    }
    /**
     * 热重载平台配置
     * 清除 require 缓存并重新扫描平台目录
     */
    async reload() {
        console.log('[PluginManager] Starting hot reload...');
        // 清除平台相关的 require 缓存
        for (const root of pluginRoots) {
            if (!(0, fs_1.existsSync)(root)) {
                continue;
            }
            const dirNames = (0, fs_1.readdirSync)(root);
            for (const dirName of dirNames) {
                const platformPath = (0, path_1.join)(root, dirName);
                // 清除该平台目录下所有模块的缓存
                Object.keys(require.cache).forEach((key) => {
                    if (key.startsWith(platformPath)) {
                        console.log(`[PluginManager] Clearing cache: ${key}`);
                        delete require.cache[key];
                    }
                });
            }
        }
        // 重置内部状态
        this.bundleConfigs = {};
        this.commonOptionConfig = {};
        this.pkgOptionConfigs = {};
        this.platformConfig = {};
        this.buildTemplateConfigMap = {};
        const compsMap = {};
        this.pkgOptionConfigs = compsMap;
        this.configMap = JSON.parse(JSON.stringify(compsMap));
        this.customBuildStages = JSON.parse(JSON.stringify(compsMap));
        this.builderPathsMap = {};
        this.customBuildStagesMap = {};
        this.packageRegisterInfo = new Map();
        this.platformRegisterInfoPool = new Map();
        // 重新初始化
        await this.init();
        console.log('[PluginManager] Platforms found after reload:', Array.from(this.platformRegisterInfoPool.keys()));
        // 重新注册所有平台
        await this.registerAllPlatform();
        console.log('[PluginManager] Hot reload completed!');
    }
    async registerAllPlatform() {
        for (const platform of this.platformRegisterInfoPool.keys()) {
            try {
                await this.register(platform);
            }
            catch (error) {
                console.error(error);
                console.error(`register platform ${platform} failed!`);
            }
        }
    }
    async register(platform) {
        if (this.platformConfig[platform]) {
            console.debug(`platform ${platform} has register already!`);
            return;
        }
        const info = this.platformRegisterInfoPool.get(platform);
        if (!info) {
            throw new Error(`Can not find platform register info for ${platform}`);
        }
        await this.registerPlatform(info);
        await this.internalRegister(info);
        console.log(`register platform ${platform} success!`);
    }
    checkPlatform(platform) {
        try {
            return !!platform && !!this.platformConfig[platform].platformType;
        }
        catch (error) {
            return false;
        }
    }
    async registerPlatform(registerInfo) {
        const { platform, config } = registerInfo;
        if (this.platformConfig[platform]) {
            console.error(`platform ${platform} has register already!`);
            return;
        }
        this.configMap[platform] = {};
        this.platformConfig[platform] = {};
        if (config.assetBundleConfig) {
            this.bundleConfigs[platform] = Object.assign(this.bundleConfigs[platform] || {}, {
                platformType: config.assetBundleConfig.platformType,
                supportOptions: {
                    compressionType: config.assetBundleConfig.supportedCompressionTypes,
                },
            });
        }
        // 注册压缩纹理配置，需要在平台剔除之前
        if (typeof config.textureCompressConfig === 'object') {
            const configGroupsInfo = texture_compress_1.configGroups[config.textureCompressConfig.platformType];
            if (!configGroupsInfo) {
                console.error(`Invalid platformType ${config.textureCompressConfig.platformType}`);
            }
            else {
                configGroupsInfo.support.rgb = lodash_1.default.union(configGroupsInfo.support.rgb, config.textureCompressConfig.support.rgb);
                configGroupsInfo.support.rgba = lodash_1.default.union(configGroupsInfo.support.rgba, config.textureCompressConfig.support.rgba);
                if (configGroupsInfo.defaultSupport) {
                    config.textureCompressConfig.support.rgb = lodash_1.default.union(config.textureCompressConfig.support.rgb, configGroupsInfo.defaultSupport.rgb);
                    config.textureCompressConfig.support.rgba = lodash_1.default.union(config.textureCompressConfig.support.rgba, configGroupsInfo.defaultSupport.rgba);
                }
            }
            this.platformConfig[platform].texture = config.textureCompressConfig;
        }
        this.platformConfig[platform].name = config.displayName;
        this.platformConfig[platform].platformType = config.platformType;
        if (config.buildTemplateConfig && config.buildTemplateConfig.templates.length) {
            const label = config.displayName || platform;
            this.platformConfig[platform].createTemplateLabel = label;
            this.buildTemplateConfigMap[label] = config.buildTemplateConfig;
        }
        if (this.bundleConfigs[platform]) {
            this.platformConfig[platform].type = this.bundleConfigs[platform].platformType;
        }
    }
    async internalRegister(registerInfo) {
        const { platform, config, path } = registerInfo;
        if (!this.platformConfig[platform] || !this.platformConfig[platform].name) {
            throw new Error(`platform ${platform} has been registered!`);
        }
        const pkgName = registerInfo.pkgName || platform;
        this.pkgPriorities[pkgName] = config.priority || (path.includes(global_1.GlobalPaths.workspace) ? 1 : 0);
        this._registerI18n(registerInfo);
        // 注册校验方法
        if (typeof config.verifyRuleMap === 'object') {
            for (const [ruleName, item] of Object.entries(config.verifyRuleMap)) {
                // 添加以 平台 + 插件 作为 key 的校验规则
                validator_manager_1.validatorManager.addRule(ruleName, item, platform + pkgName);
            }
        }
        if (config.doc && !config.doc.startsWith('http')) {
            config.doc = utils_2.default.Url.getDocUrl(config.doc);
        }
        if (typeof config.options === 'object') {
            lodash_1.default.set(this.pkgOptionConfigs, `${registerInfo.platform}.${pkgName}`, config.options);
            Object.keys(config.options).forEach((key) => {
                (0, utils_1.checkConfigDefault)(config.options[key]);
            });
            await builder_config_1.default.setProject(`platforms.${platform}.packages.${platform}`, (0, utils_1.getOptionsDefault)(config.options), 'default');
        }
        // 整理通用构建选项的校验规则
        if (config.commonOptions) {
            // 此机制依赖了插件的启动顺序来写入配置
            if (!this.commonOptionConfig[platform]) {
                // 使用默认通用配置和首个插件自定义的通用配置进行融合
                this.commonOptionConfig[platform] = Object.assign({}, lodash_1.default.defaultsDeep({}, config.commonOptions, JSON.parse(JSON.stringify(builder_config_1.commonOptionConfigs))));
            }
            else {
                this.commonOptionConfig[platform] = (0, utils_1.defaultMerge)({}, this.commonOptionConfig[platform], config.commonOptions || {});
            }
            const commonOptions = config.commonOptions;
            for (const key in commonOptions) {
                if (commonOptions[key].verifyRules) {
                    this.commonOptionConfig[platform][key] = Object.assign({}, this.commonOptionConfig[platform][key], {
                        verifyKey: platform + pkgName,
                    });
                }
            }
        }
        if (config.customBuildStages) {
            // 注册构建阶段性任务
            lodash_1.default.set(this.customBuildStages, `${platform}.${pkgName}`, config.customBuildStages);
            lodash_1.default.set(this.customBuildStagesMap, `${pkgName}.${platform}`, config.customBuildStages);
            await builder_config_1.default.setProject(`platforms.${platform}.generateCompileConfig`, this.shouldGenerateOptions(platform), 'default');
        }
        this.pkgPriorities[pkgName] = config.priority || 0;
        this.configMap[platform][pkgName] = config;
        // 注册 hooks 路径
        if (registerInfo.hooks) {
            config.hooks = registerInfo.hooks;
            lodash_1.default.set(this.builderPathsMap, `${pkgName}.${platform}`, config.hooks);
        }
        // 注册构建模板菜单项
        console.debug(`[Build] internalRegister pkg(${pkgName}) in ${platform} platform success!`);
    }
    _registerI18n(registerInfo) {
        const { platform, path } = registerInfo;
        const i18nPath = (0, path_1.join)(path, 'i18n');
        if ((0, fs_1.existsSync)(i18nPath)) {
            try {
                (0, fs_1.readdirSync)(i18nPath).forEach((file) => {
                    if (file.endsWith('.json')) {
                        const lang = (0, path_1.basename)(file, '.json');
                        const path = registerInfo.pkgName || platform;
                        i18n_1.default.registerLanguagePatch(lang, path, (0, fs_extra_1.readJSONSync)((0, path_1.join)(i18nPath, file)));
                    }
                });
            }
            catch (error) {
                if (registerInfo.type === 'register') {
                    throw error;
                }
                console.error(error);
            }
        }
    }
    getCommonOptionConfigs(platform) {
        return this.commonOptionConfig[platform];
    }
    getCommonOptionConfigByKey(key, options) {
        const config = this.commonOptionConfig[options.platform] && this.commonOptionConfig[options.platform][key] || {};
        if (builder_config_1.commonOptionConfigs[key]) {
            const defaultConfig = JSON.parse(JSON.stringify(builder_config_1.commonOptionConfigs[key]));
            lodash_1.default.defaultsDeep(config, defaultConfig);
        }
        if (!config || !config.verifyRules) {
            return null;
        }
        return config;
    }
    getPackageOptionConfigByKey(key, pkgName, options) {
        if (!key || !pkgName) {
            return null;
        }
        const configs = this.pkgOptionConfigs[options.platform][pkgName];
        if (!configs) {
            return null;
        }
        return lodash_1.default.get(configs, key);
    }
    getOptionConfigByKey(key, options) {
        if (!key) {
            return null;
        }
        const keyMatch = key && (key).match(/^options.packages.(([^.]*).*)$/);
        if (!keyMatch || !keyMatch[2]) {
            return this.getCommonOptionConfigByKey(key, options);
        }
        const [, path, pkgName] = keyMatch;
        return this.getPackageOptionConfigByKey(path, pkgName, options);
    }
    /**
     * 完整校验构建参数（校验平台插件相关的参数校验）
     * @param options
     */
    async checkOptions(options) {
        // 对参数做数据验证
        let checkRes = true;
        if (this.bundleConfigs[options.platform]) {
            const supportedCompressionTypes = this.bundleConfigs[options.platform].supportOptions.compressionType;
            const compressionTypeResult = await (0, common_options_validator_1.checkBundleCompressionSetting)(options.mainBundleCompressionType, supportedCompressionTypes);
            const isValid = validator_manager_1.validator.checkWithInternalRule('valid', compressionTypeResult.newValue);
            if (isValid) {
                lodash_1.default.set(options, 'mainBundleCompressionType', compressionTypeResult.newValue);
            }
            // 有报错信息，也有修复值，只发报错不中断，使用新值
            if (compressionTypeResult.error && isValid) {
                console.warn(i18n_1.default.t('builder.warn.check_failed_with_new_value', {
                    key: 'mainBundleCompressionType',
                    value: options.mainBundleCompressionType,
                    error: i18n_1.default.transI18nName(compressionTypeResult.error) || compressionTypeResult.error,
                    newValue: JSON.stringify(compressionTypeResult.newValue),
                }));
            }
        }
        else {
            console.debug(`Can not find bundle config with platform ${options.platform}`);
        }
        // (校验处已经做了错误数据使用默认值的处理)检验数据通过后做一次数据融合
        const defaultOptions = await this.getOptionsByPlatform(options.platform);
        // lodash 的 defaultsDeep 会对数组也进行深度合并，不符合我们的使用预期，需要自己编写该函数
        const rightOptions = (0, utils_1.defaultsDeep)(JSON.parse(JSON.stringify(options)), defaultOptions);
        // 传递了 buildStageGroup 的选项，不需要做默认值合并
        if ('buildStageGroup' in options) {
            rightOptions.buildStageGroup = options.buildStageGroup;
        }
        // 通用参数的构建校验, 需要使用默认值补全所有的 key
        for (const key of Object.keys(rightOptions)) {
            if (key === 'packages') {
                continue;
            }
            const res = await this.checkCommonOptionByKey(key, rightOptions[key], rightOptions);
            if (res && res.error && res.level === 'error') {
                const errMsg = i18n_1.default.transI18nName(res.error) || res.error;
                if (!validator_manager_1.validator.checkWithInternalRule('valid', res.newValue)) {
                    checkRes = false;
                    console.error(i18n_1.default.t('builder.error.check_failed', {
                        key,
                        value: JSON.stringify(rightOptions[key]),
                        error: errMsg,
                    }));
                    // 出现检查错误，直接中断构建
                    return;
                }
                else {
                    // 常规构建如果新的值可用，不中断，只警告
                    console.warn(i18n_1.default.t('builder.warn.check_failed_with_new_value', {
                        key,
                        value: JSON.stringify(rightOptions[key]),
                        error: errMsg,
                        newValue: JSON.stringify(res.newValue),
                    }));
                }
            }
            rightOptions[key] = res.newValue;
        }
        const result = await this.checkPluginOptions(rightOptions);
        if (!result) {
            checkRes = false;
        }
        if (checkRes) {
            return rightOptions;
        }
    }
    async checkCommonOptions(options) {
        const checkRes = {};
        for (const key of Object.keys(options)) {
            if (key === 'packages') {
                continue;
            }
            // @ts-ignore
            checkRes[key] = await this.checkCommonOptionByKey(key, options[key], options);
        }
        return checkRes;
    }
    async checkCommonOptionByKey(key, value, options) {
        // 优先使用自定义的校验函数
        const res = await (0, common_options_validator_1.checkBuildCommonOptionsByKey)(key, value, options);
        if (res) {
            return res;
        }
        const config = this.getCommonOptionConfigByKey(key, options);
        if (!config) {
            return {
                newValue: value,
                error: '',
                level: 'error',
            };
        }
        const error = await validator_manager_1.validatorManager.check(value, config.verifyRules, options, this.commonOptionConfig[options.platform] && this.commonOptionConfig[options.platform][key]?.verifyKey || (options.platform + options.platform));
        return {
            error,
            newValue: error ? config.default : value,
            level: config.verifyLevel || 'error',
        };
    }
    /**
     * 校验构建插件注册的构建参数
     * @param options
     */
    async checkPluginOptions(options) {
        if (typeof options.packages !== 'object') {
            return false;
        }
        let checkRes = true;
        for (const pkgName of Object.keys(options.packages)) {
            const packageOptions = options.packages[pkgName];
            if (!packageOptions) {
                continue;
            }
            const buildConfig = exports.pluginManager.configMap[options.platform][pkgName];
            if (!buildConfig || !buildConfig.options) {
                continue;
            }
            for (const key of Object.keys(packageOptions)) {
                if (!buildConfig.options[key] || !buildConfig.options[key].verifyRules) {
                    continue;
                }
                // @ts-ignore
                const value = packageOptions[key];
                const error = await validator_manager_1.validatorManager.check(value, buildConfig.options[key].verifyRules, options, exports.pluginManager.commonOptionConfig[options.platform][key]?.verifyKey || (options.platform + pkgName));
                if (!error) {
                    continue;
                }
                let useDefault = validator_manager_1.validator.checkWithInternalRule('valid', buildConfig.options[key].default);
                // 有默认值也需要再走一遍校验
                if (useDefault) {
                    useDefault = !(await validator_manager_1.validatorManager.check(buildConfig.options[key].default, buildConfig.options[key].verifyRules, options, exports.pluginManager.commonOptionConfig[options.platform][key]?.verifyKey || (options.platform + pkgName)));
                }
                const verifyLevel = buildConfig.options[key].verifyLevel || 'error';
                const errMsg = (typeof error === 'string' && i18n_1.default.transI18nName(error)) || error;
                if (!useDefault && verifyLevel === 'error') {
                    console.error(i18n_1.default.t('builder.error.check_failed', {
                        key: `options.packages.${pkgName}.${key}`,
                        value: JSON.stringify(value),
                        error: errMsg,
                    }));
                    checkRes = false;
                    continue;
                }
                else {
                    const consoleType = (verifyLevel !== 'error' && console_1.newConsole[verifyLevel]) ? verifyLevel : 'warn';
                    // 有报错信息，但有默认值，报错后填充默认值
                    console_1.newConsole[consoleType](i18n_1.default.t('builder.warn.check_failed_with_new_value', {
                        key: `options.packages.${pkgName}.${key}`,
                        value: JSON.stringify(value),
                        error: errMsg,
                        newValue: JSON.stringify(buildConfig.options[key].default),
                    }));
                    lodash_1.default.set(packageOptions, key, buildConfig.options[key].default);
                }
            }
        }
        return checkRes;
    }
    shouldGenerateOptions(platform) {
        const customBuildStageMap = this.customBuildStages[platform];
        return !!Object.values(customBuildStageMap).find((stages) => stages.find((stageItem => stageItem.requiredBuildOptions !== false)));
    }
    /**
     * 获取平台默认值
     * @param platform
     */
    async getOptionsByPlatform(platform) {
        const options = await builder_config_1.default.getProject(`platforms.${platform}`);
        const commonOptions = await builder_config_1.default.getProject(`common`);
        commonOptions.platform = platform;
        commonOptions.outputName = platform;
        return Object.assign(commonOptions, options);
    }
    getTexturePlatformConfigs() {
        const result = {};
        Object.keys(this.platformConfig).forEach((platform) => {
            result[platform] = {
                name: this.platformConfig[platform].name,
                textureCompressConfig: this.platformConfig[platform].texture,
            };
        });
        return result;
    }
    queryPlatformConfig() {
        return {
            native: Object.keys(this.platformConfig).filter((platform) => platforms_options_1.NATIVE_PLATFORM.includes(platform)),
            config: this.platformConfig,
        };
    }
    /**
     * 获取带有钩子函数的构建阶段任务
     * @param platform
     * @returns
     */
    getBuildStageWithHookTasks(platform, taskName) {
        const customStages = this.customBuildStages[platform];
        if (!customStages) {
            return null;
        }
        const pkgNameOrder = this.sortPkgNameWidthPriority(Object.keys(customStages));
        for (const pkgName of pkgNameOrder) {
            const stage = customStages[pkgName].find((item) => item.hook === taskName);
            if (stage) {
                return stage;
            }
        }
        return null;
    }
    /**
     * 根据插件权重传参的插件数组
     * @param pkgNames
     * @returns
     */
    sortPkgNameWidthPriority(pkgNames) {
        return pkgNames.sort((a, b) => {
            // 平台构建插件的顺序始终在外部注册的任意插件之上
            if (!platforms_options_1.PLATFORMS.includes(a) && platforms_options_1.PLATFORMS.includes(b)) {
                return 1;
            }
            else if (platforms_options_1.PLATFORMS.includes(a) && !platforms_options_1.PLATFORMS.includes(b)) {
                return -1;
            }
            return this.pkgPriorities[b] - this.pkgPriorities[a];
        });
    }
    /**
     * 获取平台插件的构建路径信息
     * @param platform
     */
    getHooksInfo(platform) {
        // 为了保障插件的先后注册顺序，采用了数组的方式传递
        const result = {
            pkgNameOrder: [],
            infos: {},
        };
        Object.keys(this.builderPathsMap[platform]).forEach((pkgName) => {
            result.infos[pkgName] = {
                path: this.builderPathsMap[platform][pkgName],
                internal: pkgName === platform,
            };
        });
        result.pkgNameOrder = this.sortPkgNameWidthPriority(Object.keys(result.infos));
        return result;
    }
    getBuildTemplateConfig(platform) {
        return this.buildTemplateConfigMap[this.platformConfig[platform].createTemplateLabel];
    }
    /**
     * 根据类型获取对应的执行方法
     * @param type
     * @returns
     */
    getAssetHandlers(type) {
        const pkgNames = Object.keys(this.assetHandlers[type]);
        return {
            pkgNameOrder: this.sortPkgNameWidthPriority(pkgNames),
            handles: this.assetHandlers[type],
        };
    }
}
exports.PluginManager = PluginManager;
exports.pluginManager = new PluginManager();
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicGx1Z2luLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vc3JjL2NvcmUvYnVpbGRlci9tYW5hZ2VyL3BsdWdpbi50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFBQSxvREFBa0M7QUFDbEMsK0JBQXNDO0FBQ3RDLGdGQUFnSDtBQUNoSCxrRUFBd0U7QUFDeEUsa0VBQXlFO0FBQ3pFLDBDQUFpSDtBQUdqSCw2REFBcUM7QUFDckMsMkRBQW1DO0FBQ25DLG9EQUE0QjtBQUM1QixnRUFBeUQ7QUFDekQsZ0RBQWdEO0FBQ2hELDBFQUE2RTtBQUM3RSw0Q0FBOEM7QUFDOUMsMkJBQTZDO0FBQzdDLDZEQUFxQztBQUNyQyx1Q0FBd0M7QUFheEMscUJBQXFCO0FBQ3JCLE1BQU0sdUJBQXVCLEdBQThCLENBQUMsa0JBQWtCLENBQUMsQ0FBQztBQUVoRixNQUFNLFdBQVcsR0FBRztJQUNoQixJQUFBLFdBQUksRUFBQyxTQUFTLEVBQUUsY0FBYyxDQUFDO0lBQy9CLElBQUEsV0FBSSxFQUFDLG9CQUFXLENBQUMsU0FBUyxFQUFFLG9CQUFvQixDQUFDO0NBQ3BELENBQUM7QUFFRixTQUFTLGVBQWUsQ0FBQyxJQUFZLEVBQUUsT0FBZTtJQUNsRCxNQUFNLGVBQWUsR0FBRyxJQUFBLFdBQUksRUFBQyxJQUFJLEVBQUUsY0FBYyxDQUFDLENBQUM7SUFDbkQsSUFBSSxJQUFBLGVBQVUsRUFBQyxlQUFlLENBQUMsRUFBRSxDQUFDO1FBQzlCLE1BQU0sV0FBVyxHQUFHLE9BQU8sQ0FBQyxlQUFlLENBQUMsQ0FBQztRQUM3QyxNQUFNLE9BQU8sR0FBeUIsV0FBVyxDQUFDLFdBQVcsQ0FBQyxPQUFPLENBQUM7UUFDdEUsSUFBSSxDQUFDLE9BQU8sQ0FBQyxRQUFRLEVBQUUsQ0FBQztZQUNwQixPQUFPLElBQUksQ0FBQztRQUNoQixDQUFDO1FBQ0QsT0FBTztZQUNILFFBQVEsRUFBRSxPQUFPLENBQUMsUUFBUTtZQUMxQixLQUFLLEVBQUUsT0FBTyxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUMsSUFBQSxXQUFJLEVBQUMsSUFBSSxFQUFFLE9BQU8sQ0FBQyxLQUFLLENBQUMsQ0FBQyxDQUFDLENBQUMsU0FBUztZQUM1RCxNQUFNLEVBQUUsT0FBTyxDQUFDLElBQUEsV0FBSSxFQUFDLElBQUksRUFBRSxPQUFPLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxPQUFPO1lBQ25ELElBQUksRUFBRSxJQUFJO1lBQ1YsSUFBSSxFQUFFLFVBQVU7U0FDbkIsQ0FBQztJQUNOLENBQUM7SUFFRCxJQUFJLGVBQUssQ0FBQyxJQUFJLENBQUMsUUFBUSxDQUFDLG9CQUFXLENBQUMsU0FBUyxFQUFFLElBQUksQ0FBQyxFQUFFLENBQUM7UUFDbkQsSUFBSSw2QkFBUyxDQUFDLFFBQVEsQ0FBQyxPQUFPLENBQUMsRUFBRSxDQUFDO1lBQzlCLE9BQU87Z0JBQ0gsUUFBUSxFQUFFLElBQUEsZUFBUSxFQUFDLElBQUksQ0FBQztnQkFDeEIsSUFBSSxFQUFFLElBQUk7Z0JBQ1YsTUFBTSxFQUFFLE9BQU8sQ0FBQyxJQUFBLFdBQUksRUFBQyxJQUFJLEVBQUUsUUFBUSxDQUFDLENBQUMsQ0FBQyxPQUFPO2dCQUM3QyxLQUFLLEVBQUUsSUFBQSxXQUFJLEVBQUMsSUFBSSxFQUFFLE9BQU8sQ0FBQztnQkFDMUIsSUFBSSxFQUFFLFVBQVU7YUFDbkIsQ0FBQztRQUNOLENBQUM7UUFDRCxPQUFPLElBQUksQ0FBQztJQUNoQixDQUFDO0lBRUQsTUFBTSxJQUFJLEtBQUssQ0FBQyxzQ0FBc0MsSUFBSSxFQUFFLENBQUMsQ0FBQztBQUNsRSxDQUFDO0FBRUQsS0FBSyxVQUFVLGNBQWMsQ0FBQyxJQUFZO0lBQ3RDLE1BQU0sUUFBUSxHQUFHLElBQUEsZ0JBQVcsRUFBQyxJQUFJLENBQUMsQ0FBQztJQUNuQyxNQUFNLEdBQUcsR0FBNEIsRUFBRSxDQUFDO0lBQ3hDLEtBQUssTUFBTSxPQUFPLElBQUksUUFBUSxFQUFFLENBQUM7UUFDN0IsSUFBSSxDQUFDO1lBQ0QsTUFBTSxZQUFZLEdBQUcsTUFBTSxlQUFlLENBQUMsSUFBQSxXQUFJLEVBQUMsSUFBSSxFQUFFLE9BQU8sQ0FBQyxFQUFFLE9BQU8sQ0FBQyxDQUFDO1lBQ3pFLFlBQVksSUFBSSxHQUFHLENBQUMsSUFBSSxDQUFDLFlBQVksQ0FBQyxDQUFDO1FBQzNDLENBQUM7UUFBQyxPQUFPLEtBQUssRUFBRSxDQUFDO1lBQ2IsT0FBTyxDQUFDLEtBQUssQ0FBQyxLQUFLLENBQUMsQ0FBQztZQUNyQixPQUFPLENBQUMsS0FBSyxDQUFDLDZDQUE2QyxJQUFJLEVBQUUsQ0FBQyxDQUFDO1FBQ3ZFLENBQUM7SUFDTCxDQUFDO0lBQ0QsT0FBTyxHQUFHLENBQUM7QUFDZixDQUFDO0FBRUQsTUFBYSxhQUFjLFNBQVEsZ0JBQVk7SUFDM0MsU0FBUztJQUNGLGFBQWEsR0FBeUMsRUFBRSxDQUFDO0lBQ3pELGtCQUFrQixHQUFnRixFQUFFLENBQUM7SUFDckcsZ0JBQWdCLEdBQW9ELEVBQUUsQ0FBQztJQUN2RSxjQUFjLEdBQW9DLEVBQUUsQ0FBQztJQUNyRCxzQkFBc0IsR0FBd0MsRUFBRSxDQUFDO0lBQ2pFLFNBQVMsQ0FBNkQsQ0FBQyxpQkFBaUI7SUFDL0Ysb0RBQW9EO0lBQzVDLGVBQWUsR0FBMkMsRUFBRSxDQUFDO0lBQzdELG9CQUFvQixHQUl4QixFQUFFLENBQUM7SUFDRyxpQkFBaUIsQ0FFeEI7SUFFSCxnRkFBZ0Y7SUFDeEUsYUFBYSxHQUFHLEVBQW9CLENBQUM7SUFDN0Msa0RBQWtEO0lBQy9CLGFBQWEsR0FBMkIsRUFBRSxDQUFDO0lBRTlELGFBQWE7SUFDTixtQkFBbUIsR0FBcUMsSUFBSSxHQUFHLEVBQUUsQ0FBQztJQUVqRSx3QkFBd0IsR0FBdUMsSUFBSSxHQUFHLEVBQUUsQ0FBQztJQUVqRjtRQUNJLEtBQUssRUFBRSxDQUFDO1FBQ1IsTUFBTSxRQUFRLEdBQVEsRUFBRSxDQUFDO1FBQ3pCLElBQUksQ0FBQyxnQkFBZ0IsR0FBRyxRQUFRLENBQUM7UUFDakMsSUFBSSxDQUFDLFNBQVMsR0FBRyxJQUFJLENBQUMsS0FBSyxDQUFDLElBQUksQ0FBQyxTQUFTLENBQUMsUUFBUSxDQUFDLENBQUMsQ0FBQztRQUN0RCxJQUFJLENBQUMsaUJBQWlCLEdBQUcsSUFBSSxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLFFBQVEsQ0FBQyxDQUFDLENBQUM7UUFDOUQsdUJBQXVCLENBQUMsT0FBTyxDQUFDLENBQUMsV0FBVyxFQUFFLEVBQUU7WUFDNUMsSUFBSSxDQUFDLGFBQWEsQ0FBQyxXQUFXLENBQUMsR0FBRyxFQUFFLENBQUM7UUFDekMsQ0FBQyxDQUFDLENBQUM7SUFDUCxDQUFDO0lBRUQsS0FBSyxDQUFDLElBQUk7UUFDTixLQUFLLE1BQU0sSUFBSSxJQUFJLFdBQVcsRUFBRSxDQUFDO1lBQzdCLElBQUksQ0FBQyxJQUFBLGVBQVUsRUFBQyxJQUFJLENBQUMsRUFBRSxDQUFDO2dCQUNwQixTQUFTO1lBQ2IsQ0FBQztZQUNELE1BQU0sS0FBSyxHQUFHLE1BQU0sY0FBYyxDQUFDLElBQUksQ0FBQyxDQUFDO1lBQ3pDLEtBQUssTUFBTSxJQUFJLElBQUksS0FBSyxFQUFFLENBQUM7Z0JBQ3ZCLElBQUksQ0FBQyx3QkFBd0IsQ0FBQyxHQUFHLENBQUMsSUFBSSxDQUFDLFFBQVEsRUFBRSxJQUFJLENBQUMsQ0FBQztZQUMzRCxDQUFDO1FBQ0wsQ0FBQztJQUNMLENBQUM7SUFFTSxLQUFLLENBQUMsbUJBQW1CO1FBQzVCLEtBQUssTUFBTSxRQUFRLElBQUksSUFBSSxDQUFDLHdCQUF3QixDQUFDLElBQUksRUFBRSxFQUFFLENBQUM7WUFDMUQsSUFBSSxDQUFDO2dCQUNELE1BQU0sSUFBSSxDQUFDLFFBQVEsQ0FBQyxRQUFRLENBQUMsQ0FBQztZQUNsQyxDQUFDO1lBQUMsT0FBTyxLQUFLLEVBQUUsQ0FBQztnQkFDYixPQUFPLENBQUMsS0FBSyxDQUFDLEtBQUssQ0FBQyxDQUFDO2dCQUNyQixPQUFPLENBQUMsS0FBSyxDQUFDLHFCQUFxQixRQUFRLFVBQVUsQ0FBQyxDQUFDO1lBQzNELENBQUM7UUFDTCxDQUFDO0lBQ0wsQ0FBQztJQUVNLEtBQUssQ0FBQyxRQUFRLENBQUMsUUFBZ0I7UUFDbEMsSUFBSSxJQUFJLENBQUMsY0FBYyxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUM7WUFDaEMsT0FBTyxDQUFDLEtBQUssQ0FBQyxZQUFZLFFBQVEsd0JBQXdCLENBQUMsQ0FBQztZQUM1RCxPQUFPO1FBQ1gsQ0FBQztRQUNELE1BQU0sSUFBSSxHQUFHLElBQUksQ0FBQyx3QkFBd0IsQ0FBQyxHQUFHLENBQUMsUUFBUSxDQUFDLENBQUM7UUFDekQsSUFBSSxDQUFDLElBQUksRUFBRSxDQUFDO1lBQ1IsTUFBTSxJQUFJLEtBQUssQ0FBQywyQ0FBMkMsUUFBUSxFQUFFLENBQUMsQ0FBQztRQUMzRSxDQUFDO1FBQ0QsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsSUFBSSxDQUFDLENBQUM7UUFDbEMsTUFBTSxJQUFJLENBQUMsZ0JBQWdCLENBQUMsSUFBSSxDQUFDLENBQUM7UUFDbEMsT0FBTyxDQUFDLEdBQUcsQ0FBQyxxQkFBcUIsUUFBUSxXQUFXLENBQUMsQ0FBQztJQUMxRCxDQUFDO0lBRU0sYUFBYSxDQUFDLFFBQWdCO1FBQ2pDLElBQUksQ0FBQztZQUNELE9BQU8sQ0FBQyxDQUFDLFFBQVEsSUFBSSxDQUFDLENBQUMsSUFBSSxDQUFDLGNBQWMsQ0FBQyxRQUFRLENBQUMsQ0FBQyxZQUFZLENBQUM7UUFDdEUsQ0FBQztRQUFDLE9BQU8sS0FBSyxFQUFFLENBQUM7WUFDYixPQUFPLEtBQUssQ0FBQztRQUNqQixDQUFDO0lBQ0wsQ0FBQztJQUVPLEtBQUssQ0FBQyxnQkFBZ0IsQ0FBQyxZQUFtQztRQUM5RCxNQUFNLEVBQUUsUUFBUSxFQUFFLE1BQU0sRUFBRSxHQUFHLFlBQVksQ0FBQztRQUMxQyxJQUFJLElBQUksQ0FBQyxjQUFjLENBQUMsUUFBUSxDQUFDLEVBQUUsQ0FBQztZQUNoQyxPQUFPLENBQUMsS0FBSyxDQUFDLFlBQVksUUFBUSx3QkFBd0IsQ0FBQyxDQUFDO1lBQzVELE9BQU87UUFDWCxDQUFDO1FBQ0QsSUFBSSxDQUFDLFNBQVMsQ0FBQyxRQUFRLENBQUMsR0FBRyxFQUFFLENBQUM7UUFDOUIsSUFBSSxDQUFDLGNBQWMsQ0FBQyxRQUFRLENBQUMsR0FBRyxFQUFxQixDQUFDO1FBQ3RELElBQUksTUFBTSxDQUFDLGlCQUFpQixFQUFFLENBQUM7WUFDM0IsSUFBSSxDQUFDLGFBQWEsQ0FBQyxRQUFRLENBQUMsR0FBRyxNQUFNLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxhQUFhLENBQUMsUUFBUSxDQUFDLElBQUksRUFBRSxFQUFFO2dCQUM3RSxZQUFZLEVBQUUsTUFBTSxDQUFDLGlCQUFpQixDQUFDLFlBQVk7Z0JBQ25ELGNBQWMsRUFBRTtvQkFDWixlQUFlLEVBQUUsTUFBTSxDQUFDLGlCQUFpQixDQUFDLHlCQUF5QjtpQkFDdEU7YUFDSixDQUFDLENBQUM7UUFDUCxDQUFDO1FBQ0QscUJBQXFCO1FBQ3JCLElBQUksT0FBTyxNQUFNLENBQUMscUJBQXFCLEtBQUssUUFBUSxFQUFFLENBQUM7WUFDbkQsTUFBTSxnQkFBZ0IsR0FBc0IsK0JBQVksQ0FBQyxNQUFNLENBQUMscUJBQXFCLENBQUMsWUFBWSxDQUFDLENBQUM7WUFDcEcsSUFBSSxDQUFDLGdCQUFnQixFQUFFLENBQUM7Z0JBQ3BCLE9BQU8sQ0FBQyxLQUFLLENBQUMsd0JBQXdCLE1BQU0sQ0FBQyxxQkFBcUIsQ0FBQyxZQUFZLEVBQUUsQ0FBQyxDQUFDO1lBQ3ZGLENBQUM7aUJBQU0sQ0FBQztnQkFDSixnQkFBZ0IsQ0FBQyxPQUFPLENBQUMsR0FBRyxHQUFHLGdCQUFNLENBQUMsS0FBSyxDQUFDLGdCQUFnQixDQUFDLE9BQU8sQ0FBQyxHQUFHLEVBQUUsTUFBTSxDQUFDLHFCQUFxQixDQUFDLE9BQU8sQ0FBQyxHQUFHLENBQUMsQ0FBQztnQkFDcEgsZ0JBQWdCLENBQUMsT0FBTyxDQUFDLElBQUksR0FBRyxnQkFBTSxDQUFDLEtBQUssQ0FBQyxnQkFBZ0IsQ0FBQyxPQUFPLENBQUMsSUFBSSxFQUFFLE1BQU0sQ0FBQyxxQkFBcUIsQ0FBQyxPQUFPLENBQUMsSUFBSSxDQUFDLENBQUM7Z0JBQ3ZILElBQUksZ0JBQWdCLENBQUMsY0FBYyxFQUFFLENBQUM7b0JBQ2xDLE1BQU0sQ0FBQyxxQkFBcUIsQ0FBQyxPQUFPLENBQUMsR0FBRyxHQUFHLGdCQUFNLENBQUMsS0FBSyxDQUNuRCxNQUFNLENBQUMscUJBQXFCLENBQUMsT0FBTyxDQUFDLEdBQUcsRUFDeEMsZ0JBQWdCLENBQUMsY0FBYyxDQUFDLEdBQUcsQ0FDdEMsQ0FBQztvQkFDRixNQUFNLENBQUMscUJBQXFCLENBQUMsT0FBTyxDQUFDLElBQUksR0FBRyxnQkFBTSxDQUFDLEtBQUssQ0FDcEQsTUFBTSxDQUFDLHFCQUFxQixDQUFDLE9BQU8sQ0FBQyxJQUFJLEVBQ3pDLGdCQUFnQixDQUFDLGNBQWMsQ0FBQyxJQUFJLENBQ3ZDLENBQUM7Z0JBQ04sQ0FBQztZQUNMLENBQUM7WUFDRCxJQUFJLENBQUMsY0FBYyxDQUFDLFFBQVEsQ0FBQyxDQUFDLE9BQU8sR0FBRyxNQUFNLENBQUMscUJBQXFCLENBQUM7UUFDekUsQ0FBQztRQUNELElBQUksQ0FBQyxjQUFjLENBQUMsUUFBUSxDQUFDLENBQUMsSUFBSSxHQUFHLE1BQU0sQ0FBQyxXQUFXLENBQUM7UUFDeEQsSUFBSSxDQUFDLGNBQWMsQ0FBQyxRQUFRLENBQUMsQ0FBQyxZQUFZLEdBQUksTUFBcUMsQ0FBQyxZQUFZLENBQUM7UUFFakcsSUFBSSxNQUFNLENBQUMsbUJBQW1CLElBQUksTUFBTSxDQUFDLG1CQUFtQixDQUFDLFNBQVMsQ0FBQyxNQUFNLEVBQUUsQ0FBQztZQUM1RSxNQUFNLEtBQUssR0FBRyxNQUFNLENBQUMsV0FBVyxJQUFJLFFBQVEsQ0FBQztZQUM3QyxJQUFJLENBQUMsY0FBYyxDQUFDLFFBQVEsQ0FBQyxDQUFDLG1CQUFtQixHQUFHLEtBQUssQ0FBQztZQUMxRCxJQUFJLENBQUMsc0JBQXNCLENBQUMsS0FBSyxDQUFDLEdBQUcsTUFBTSxDQUFDLG1CQUFtQixDQUFDO1FBQ3BFLENBQUM7UUFDRCxJQUFJLElBQUksQ0FBQyxhQUFhLENBQUMsUUFBUSxDQUFDLEVBQUUsQ0FBQztZQUMvQixJQUFJLENBQUMsY0FBYyxDQUFDLFFBQVEsQ0FBQyxDQUFDLElBQUksR0FBRyxJQUFJLENBQUMsYUFBYSxDQUFDLFFBQVEsQ0FBQyxDQUFDLFlBQVksQ0FBQztRQUNuRixDQUFDO0lBQ0wsQ0FBQztJQUVPLEtBQUssQ0FBQyxnQkFBZ0IsQ0FBQyxZQUFrQztRQUM3RCxNQUFNLEVBQUUsUUFBUSxFQUFFLE1BQU0sRUFBRSxJQUFJLEVBQUUsR0FBRyxZQUFZLENBQUM7UUFDaEQsSUFBSSxDQUFDLElBQUksQ0FBQyxjQUFjLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsY0FBYyxDQUFDLFFBQVEsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO1lBQ3hFLE1BQU0sSUFBSSxLQUFLLENBQUMsWUFBWSxRQUFRLHVCQUF1QixDQUFDLENBQUM7UUFDakUsQ0FBQztRQUVELE1BQU0sT0FBTyxHQUFHLFlBQVksQ0FBQyxPQUFPLElBQUksUUFBUSxDQUFDO1FBQ2pELElBQUksQ0FBQyxhQUFhLENBQUMsT0FBTyxDQUFDLEdBQUcsTUFBTSxDQUFDLFFBQVEsSUFBSSxDQUFDLElBQUksQ0FBQyxRQUFRLENBQUMsb0JBQVcsQ0FBQyxTQUFTLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUNoRyxJQUFJLENBQUMsYUFBYSxDQUFDLFlBQVksQ0FBQyxDQUFDO1FBQ2pDLFNBQVM7UUFDVCxJQUFJLE9BQU8sTUFBTSxDQUFDLGFBQWEsS0FBSyxRQUFRLEVBQUUsQ0FBQztZQUMzQyxLQUFLLE1BQU0sQ0FBQyxRQUFRLEVBQUUsSUFBSSxDQUFDLElBQUksTUFBTSxDQUFDLE9BQU8sQ0FBQyxNQUFNLENBQUMsYUFBYSxDQUFDLEVBQUUsQ0FBQztnQkFDbEUsMkJBQTJCO2dCQUMzQixvQ0FBZ0IsQ0FBQyxPQUFPLENBQUMsUUFBUSxFQUFFLElBQUksRUFBRSxRQUFRLEdBQUcsT0FBTyxDQUFDLENBQUM7WUFDakUsQ0FBQztRQUNMLENBQUM7UUFFRCxJQUFJLE1BQU0sQ0FBQyxHQUFHLElBQUksQ0FBQyxNQUFNLENBQUMsR0FBRyxDQUFDLFVBQVUsQ0FBQyxNQUFNLENBQUMsRUFBRSxDQUFDO1lBQy9DLE1BQU0sQ0FBQyxHQUFHLEdBQUcsZUFBSyxDQUFDLEdBQUcsQ0FBQyxTQUFTLENBQUMsTUFBTSxDQUFDLEdBQUcsQ0FBQyxDQUFDO1FBQ2pELENBQUM7UUFDRCxJQUFJLE9BQU8sTUFBTSxDQUFDLE9BQU8sS0FBSyxRQUFRLEVBQUUsQ0FBQztZQUNyQyxnQkFBTSxDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsZ0JBQWdCLEVBQUUsR0FBRyxZQUFZLENBQUMsUUFBUSxJQUFJLE9BQU8sRUFBRSxFQUFFLE1BQU0sQ0FBQyxPQUFPLENBQUMsQ0FBQztZQUN6RixNQUFNLENBQUMsSUFBSSxDQUFDLE1BQU0sQ0FBQyxPQUFPLENBQUMsQ0FBQyxPQUFPLENBQUMsQ0FBQyxHQUFHLEVBQUUsRUFBRTtnQkFDeEMsSUFBQSwwQkFBa0IsRUFBQyxNQUFNLENBQUMsT0FBUSxDQUFDLEdBQUcsQ0FBQyxDQUFDLENBQUM7WUFDN0MsQ0FBQyxDQUFDLENBQUM7WUFDSCxNQUFNLHdCQUFhLENBQUMsVUFBVSxDQUFDLGFBQWEsUUFBUSxhQUFhLFFBQVEsRUFBRSxFQUFFLElBQUEseUJBQWlCLEVBQUMsTUFBTSxDQUFDLE9BQU8sQ0FBQyxFQUFFLFNBQVMsQ0FBQyxDQUFDO1FBQy9ILENBQUM7UUFFRCxnQkFBZ0I7UUFDaEIsSUFBSSxNQUFNLENBQUMsYUFBYSxFQUFFLENBQUM7WUFDdkIscUJBQXFCO1lBQ3JCLElBQUksQ0FBQyxJQUFJLENBQUMsa0JBQWtCLENBQUMsUUFBUSxDQUFDLEVBQUUsQ0FBQztnQkFDckMsNEJBQTRCO2dCQUM1QixJQUFJLENBQUMsa0JBQWtCLENBQUMsUUFBUSxDQUFDLEdBQUcsTUFBTSxDQUFDLE1BQU0sQ0FBQyxFQUFFLEVBQUUsZ0JBQU0sQ0FBQyxZQUFZLENBQUMsRUFBRSxFQUFFLE1BQU0sQ0FBQyxhQUFhLEVBQUUsSUFBSSxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLG9DQUFtQixDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUM7WUFDMUosQ0FBQztpQkFBTSxDQUFDO2dCQUNKLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxRQUFRLENBQUMsR0FBRyxJQUFBLG9CQUFZLEVBQUMsRUFBRSxFQUFFLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxRQUFRLENBQUMsRUFBRSxNQUFNLENBQUMsYUFBYSxJQUFJLEVBQUUsQ0FBQyxDQUFDO1lBQ3hILENBQUM7WUFDRCxNQUFNLGFBQWEsR0FBRyxNQUFNLENBQUMsYUFBYSxDQUFDO1lBQzNDLEtBQUssTUFBTSxHQUFHLElBQUksYUFBYSxFQUFFLENBQUM7Z0JBQzlCLElBQUksYUFBYSxDQUFDLEdBQUcsQ0FBQyxDQUFDLFdBQVcsRUFBRSxDQUFDO29CQUNqQyxJQUFJLENBQUMsa0JBQWtCLENBQUMsUUFBUSxDQUFDLENBQUMsR0FBRyxDQUFDLEdBQUcsTUFBTSxDQUFDLE1BQU0sQ0FBQyxFQUFFLEVBQUUsSUFBSSxDQUFDLGtCQUFrQixDQUFDLFFBQVEsQ0FBQyxDQUFDLEdBQUcsQ0FBQyxFQUFFO3dCQUMvRixTQUFTLEVBQUUsUUFBUSxHQUFHLE9BQU87cUJBQ2hDLENBQUMsQ0FBQztnQkFDUCxDQUFDO1lBQ0wsQ0FBQztRQUNMLENBQUM7UUFDRCxJQUFJLE1BQU0sQ0FBQyxpQkFBaUIsRUFBRSxDQUFDO1lBQzNCLFlBQVk7WUFDWixnQkFBTSxDQUFDLEdBQUcsQ0FBQyxJQUFJLENBQUMsaUJBQWlCLEVBQUUsR0FBRyxRQUFRLElBQUksT0FBTyxFQUFFLEVBQUUsTUFBTSxDQUFDLGlCQUFpQixDQUFDLENBQUM7WUFDdkYsZ0JBQU0sQ0FBQyxHQUFHLENBQUMsSUFBSSxDQUFDLG9CQUFvQixFQUFFLEdBQUcsT0FBTyxJQUFJLFFBQVEsRUFBRSxFQUFFLE1BQU0sQ0FBQyxpQkFBaUIsQ0FBQyxDQUFDO1lBQzFGLE1BQU0sd0JBQWEsQ0FBQyxVQUFVLENBQUMsYUFBYSxRQUFRLHdCQUF3QixFQUFFLElBQUksQ0FBQyxxQkFBcUIsQ0FBQyxRQUFRLENBQUMsRUFBRSxTQUFTLENBQUMsQ0FBQztRQUNuSSxDQUFDO1FBRUQsSUFBSSxDQUFDLGFBQWEsQ0FBQyxPQUFPLENBQUMsR0FBRyxNQUFNLENBQUMsUUFBUSxJQUFJLENBQUMsQ0FBQztRQUNuRCxJQUFJLENBQUMsU0FBUyxDQUFDLFFBQVEsQ0FBQyxDQUFDLE9BQU8sQ0FBQyxHQUFHLE1BQU0sQ0FBQztRQUMzQyxjQUFjO1FBQ2QsSUFBSSxZQUFZLENBQUMsS0FBSyxFQUFFLENBQUM7WUFDckIsTUFBTSxDQUFDLEtBQUssR0FBRyxZQUFZLENBQUMsS0FBSyxDQUFDO1lBQ2xDLGdCQUFNLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxlQUFlLEVBQUUsR0FBRyxPQUFPLElBQUksUUFBUSxFQUFFLEVBQUUsTUFBTSxDQUFDLEtBQUssQ0FBQyxDQUFDO1FBQzdFLENBQUM7UUFDRCxZQUFZO1FBQ1osT0FBTyxDQUFDLEtBQUssQ0FBQyxnQ0FBZ0MsT0FBTyxRQUFRLFFBQVEsb0JBQW9CLENBQUMsQ0FBQztJQUMvRixDQUFDO0lBRUQsYUFBYSxDQUFDLFlBQWtDO1FBQzVDLE1BQU0sRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLEdBQUcsWUFBWSxDQUFDO1FBQ3hDLE1BQU0sUUFBUSxHQUFHLElBQUEsV0FBSSxFQUFDLElBQUksRUFBRSxNQUFNLENBQUMsQ0FBQztRQUNwQyxJQUFJLElBQUEsZUFBVSxFQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUM7WUFDdkIsSUFBSSxDQUFDO2dCQUNELElBQUEsZ0JBQVcsRUFBQyxRQUFRLENBQUMsQ0FBQyxPQUFPLENBQUMsQ0FBQyxJQUFJLEVBQUUsRUFBRTtvQkFDbkMsSUFBSSxJQUFJLENBQUMsUUFBUSxDQUFDLE9BQU8sQ0FBQyxFQUFFLENBQUM7d0JBQ3pCLE1BQU0sSUFBSSxHQUFHLElBQUEsZUFBUSxFQUFDLElBQUksRUFBRSxPQUFPLENBQUMsQ0FBQzt3QkFDckMsTUFBTSxJQUFJLEdBQUcsWUFBWSxDQUFDLE9BQU8sSUFBSSxRQUFRLENBQUM7d0JBQzlDLGNBQUksQ0FBQyxxQkFBcUIsQ0FBQyxJQUFJLEVBQUUsSUFBSSxFQUFFLElBQUEsdUJBQVksRUFBQyxJQUFBLFdBQUksRUFBQyxRQUFRLEVBQUUsSUFBSSxDQUFDLENBQUMsQ0FBQyxDQUFDO29CQUMvRSxDQUFDO2dCQUNMLENBQUMsQ0FBQyxDQUFDO1lBQ1AsQ0FBQztZQUFDLE9BQU8sS0FBSyxFQUFFLENBQUM7Z0JBQ2IsSUFBSSxZQUFZLENBQUMsSUFBSSxLQUFLLFVBQVUsRUFBRSxDQUFDO29CQUNuQyxNQUFNLEtBQUssQ0FBQztnQkFDaEIsQ0FBQztnQkFDRCxPQUFPLENBQUMsS0FBSyxDQUFDLEtBQUssQ0FBQyxDQUFDO1lBQ3pCLENBQUM7UUFDTCxDQUFDO0lBQ0wsQ0FBQztJQUVNLHNCQUFzQixDQUFDLFFBQWtCO1FBQzVDLE9BQU8sSUFBSSxDQUFDLGtCQUFrQixDQUFDLFFBQVEsQ0FBQyxDQUFDO0lBQzdDLENBQUM7SUFFTSwwQkFBMEIsQ0FBQyxHQUEyQixFQUFFLE9BQXlCO1FBQ3BGLE1BQU0sTUFBTSxHQUFHLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxPQUFPLENBQUMsUUFBb0IsQ0FBQyxJQUFJLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxPQUFPLENBQUMsUUFBb0IsQ0FBQyxDQUFDLEdBQUcsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUN6SSxJQUFJLG9DQUFtQixDQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUM7WUFDM0IsTUFBTSxhQUFhLEdBQUcsSUFBSSxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLG9DQUFtQixDQUFDLEdBQUcsQ0FBQyxDQUFDLENBQUMsQ0FBQztZQUMzRSxnQkFBTSxDQUFDLFlBQVksQ0FBQyxNQUFNLEVBQUUsYUFBYSxDQUFDLENBQUM7UUFDL0MsQ0FBQztRQUNELElBQUksQ0FBQyxNQUFNLElBQUksQ0FBQyxNQUFNLENBQUMsV0FBVyxFQUFFLENBQUM7WUFDakMsT0FBTyxJQUFJLENBQUM7UUFDaEIsQ0FBQztRQUNELE9BQU8sTUFBTSxDQUFDO0lBQ2xCLENBQUM7SUFFTSwyQkFBMkIsQ0FBQyxHQUFXLEVBQUUsT0FBZSxFQUFFLE9BQXlCO1FBQ3RGLElBQUksQ0FBQyxHQUFHLElBQUksQ0FBQyxPQUFPLEVBQUUsQ0FBQztZQUNuQixPQUFPLElBQUksQ0FBQztRQUNoQixDQUFDO1FBQ0QsTUFBTSxPQUFPLEdBQUcsSUFBSSxDQUFDLGdCQUFnQixDQUFDLE9BQU8sQ0FBQyxRQUFvQixDQUFDLENBQUMsT0FBTyxDQUFDLENBQUM7UUFDN0UsSUFBSSxDQUFDLE9BQU8sRUFBRSxDQUFDO1lBQ1gsT0FBTyxJQUFJLENBQUM7UUFDaEIsQ0FBQztRQUNELE9BQU8sZ0JBQU0sQ0FBQyxHQUFHLENBQUMsT0FBTyxFQUFFLEdBQUcsQ0FBQyxDQUFDO0lBQ3BDLENBQUM7SUFFTSxvQkFBb0IsQ0FBQyxHQUEyQixFQUFFLE9BQXlCO1FBQzlFLElBQUksQ0FBQyxHQUFHLEVBQUUsQ0FBQztZQUNQLE9BQU8sSUFBSSxDQUFDO1FBQ2hCLENBQUM7UUFDRCxNQUFNLFFBQVEsR0FBRyxHQUFHLElBQUksQ0FBQyxHQUFHLENBQUMsQ0FBQyxLQUFLLENBQUMsZ0NBQWdDLENBQUMsQ0FBQztRQUN0RSxJQUFJLENBQUMsUUFBUSxJQUFJLENBQUMsUUFBUSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUM7WUFDNUIsT0FBTyxJQUFJLENBQUMsMEJBQTBCLENBQUMsR0FBRyxFQUFFLE9BQU8sQ0FBQyxDQUFDO1FBQ3pELENBQUM7UUFFRCxNQUFNLENBQUMsRUFBRSxJQUFJLEVBQUUsT0FBTyxDQUFDLEdBQUcsUUFBUSxDQUFDO1FBQ25DLE9BQU8sSUFBSSxDQUFDLDJCQUEyQixDQUFDLElBQUksRUFBRSxPQUFPLEVBQUUsT0FBTyxDQUFDLENBQUM7SUFDcEUsQ0FBQztJQUVEOzs7T0FHRztJQUNJLEtBQUssQ0FBQyxZQUFZLENBQUMsT0FBb0Y7UUFDMUcsV0FBVztRQUNYLElBQUksUUFBUSxHQUFHLElBQUksQ0FBQztRQUNwQixJQUFJLElBQUksQ0FBQyxhQUFhLENBQUMsT0FBTyxDQUFDLFFBQW9CLENBQUMsRUFBRSxDQUFDO1lBQ25ELE1BQU0seUJBQXlCLEdBQUcsSUFBSSxDQUFDLGFBQWEsQ0FBQyxPQUFPLENBQUMsUUFBb0IsQ0FBQyxDQUFDLGNBQWMsQ0FBQyxlQUFlLENBQUM7WUFDbEgsTUFBTSxxQkFBcUIsR0FBRyxNQUFNLElBQUEsd0RBQTZCLEVBQUMsT0FBTyxDQUFDLHlCQUF5QixFQUFFLHlCQUF5QixDQUFDLENBQUM7WUFDaEksTUFBTSxPQUFPLEdBQUcsNkJBQVMsQ0FBQyxxQkFBcUIsQ0FBQyxPQUFPLEVBQUUscUJBQXFCLENBQUMsUUFBUSxDQUFDLENBQUM7WUFDekYsSUFBSSxPQUFPLEVBQUUsQ0FBQztnQkFDVixnQkFBTSxDQUFDLEdBQUcsQ0FBQyxPQUFPLEVBQUUsMkJBQTJCLEVBQUUscUJBQXFCLENBQUMsUUFBUSxDQUFDLENBQUM7WUFDckYsQ0FBQztZQUNELDJCQUEyQjtZQUMzQixJQUFJLHFCQUFxQixDQUFDLEtBQUssSUFBSSxPQUFPLEVBQUUsQ0FBQztnQkFDekMsT0FBTyxDQUFDLElBQUksQ0FBQyxjQUFJLENBQUMsQ0FBQyxDQUFDLDBDQUEwQyxFQUFFO29CQUM1RCxHQUFHLEVBQUUsMkJBQTJCO29CQUNoQyxLQUFLLEVBQUUsT0FBTyxDQUFDLHlCQUF5QjtvQkFDeEMsS0FBSyxFQUFFLGNBQUksQ0FBQyxhQUFhLENBQUMscUJBQXFCLENBQUMsS0FBSyxDQUFDLElBQUkscUJBQXFCLENBQUMsS0FBSztvQkFDckYsUUFBUSxFQUFFLElBQUksQ0FBQyxTQUFTLENBQUMscUJBQXFCLENBQUMsUUFBUSxDQUFDO2lCQUMzRCxDQUFDLENBQUMsQ0FBQztZQUNSLENBQUM7UUFDTCxDQUFDO2FBQU0sQ0FBQztZQUNKLE9BQU8sQ0FBQyxLQUFLLENBQUMsNENBQTRDLE9BQU8sQ0FBQyxRQUFRLEVBQUUsQ0FBQyxDQUFDO1FBQ2xGLENBQUM7UUFFRCxzQ0FBc0M7UUFDdEMsTUFBTSxjQUFjLEdBQUcsTUFBTSxJQUFJLENBQUMsb0JBQW9CLENBQUMsT0FBTyxDQUFDLFFBQVEsQ0FBQyxDQUFDO1FBQ3pFLHlEQUF5RDtRQUN6RCxNQUFNLFlBQVksR0FBRyxJQUFBLG9CQUFZLEVBQUMsSUFBSSxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLE9BQU8sQ0FBQyxDQUFDLEVBQUUsY0FBYyxDQUFDLENBQUM7UUFDdkYsb0NBQW9DO1FBQ3BDLElBQUksaUJBQWlCLElBQUksT0FBTyxFQUFFLENBQUM7WUFDL0IsWUFBWSxDQUFDLGVBQWUsR0FBRyxPQUFPLENBQUMsZUFBZSxDQUFDO1FBQzNELENBQUM7UUFDRCw4QkFBOEI7UUFDOUIsS0FBSyxNQUFNLEdBQUcsSUFBSSxNQUFNLENBQUMsSUFBSSxDQUFDLFlBQVksQ0FBQyxFQUFFLENBQUM7WUFDMUMsSUFBSSxHQUFHLEtBQUssVUFBVSxFQUFFLENBQUM7Z0JBQ3JCLFNBQVM7WUFDYixDQUFDO1lBQ0QsTUFBTSxHQUFHLEdBQUcsTUFBTSxJQUFJLENBQUMsc0JBQXNCLENBQUMsR0FBNkIsRUFBRSxZQUFZLENBQUMsR0FBRyxDQUFDLEVBQUUsWUFBWSxDQUFDLENBQUM7WUFDOUcsSUFBSSxHQUFHLElBQUksR0FBRyxDQUFDLEtBQUssSUFBSSxHQUFHLENBQUMsS0FBSyxLQUFLLE9BQU8sRUFBRSxDQUFDO2dCQUM1QyxNQUFNLE1BQU0sR0FBRyxjQUFJLENBQUMsYUFBYSxDQUFDLEdBQUcsQ0FBQyxLQUFLLENBQUMsSUFBSSxHQUFHLENBQUMsS0FBSyxDQUFDO2dCQUMxRCxJQUFJLENBQUMsNkJBQVMsQ0FBQyxxQkFBcUIsQ0FBQyxPQUFPLEVBQUUsR0FBRyxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUM7b0JBQzFELFFBQVEsR0FBRyxLQUFLLENBQUM7b0JBQ2pCLE9BQU8sQ0FBQyxLQUFLLENBQUMsY0FBSSxDQUFDLENBQUMsQ0FBQyw0QkFBNEIsRUFBRTt3QkFDL0MsR0FBRzt3QkFDSCxLQUFLLEVBQUUsSUFBSSxDQUFDLFNBQVMsQ0FBQyxZQUFZLENBQUMsR0FBRyxDQUFDLENBQUM7d0JBQ3hDLEtBQUssRUFBRSxNQUFNO3FCQUNoQixDQUFDLENBQUMsQ0FBQztvQkFDSixnQkFBZ0I7b0JBQ2hCLE9BQU87Z0JBQ1gsQ0FBQztxQkFBTSxDQUFDO29CQUNKLHNCQUFzQjtvQkFDdEIsT0FBTyxDQUFDLElBQUksQ0FBQyxjQUFJLENBQUMsQ0FBQyxDQUFDLDBDQUEwQyxFQUFFO3dCQUM1RCxHQUFHO3dCQUNILEtBQUssRUFBRSxJQUFJLENBQUMsU0FBUyxDQUFDLFlBQVksQ0FBQyxHQUFHLENBQUMsQ0FBQzt3QkFDeEMsS0FBSyxFQUFFLE1BQU07d0JBQ2IsUUFBUSxFQUFFLElBQUksQ0FBQyxTQUFTLENBQUMsR0FBRyxDQUFDLFFBQVEsQ0FBQztxQkFDekMsQ0FBQyxDQUFDLENBQUM7Z0JBQ1IsQ0FBQztZQUNMLENBQUM7WUFDRCxZQUFZLENBQUMsR0FBRyxDQUFDLEdBQUcsR0FBRyxDQUFDLFFBQVEsQ0FBQztRQUNyQyxDQUFDO1FBQ0QsTUFBTSxNQUFNLEdBQUcsTUFBTSxJQUFJLENBQUMsa0JBQWtCLENBQUMsWUFBWSxDQUFDLENBQUM7UUFDM0QsSUFBSSxDQUFDLE1BQU0sRUFBRSxDQUFDO1lBQ1YsUUFBUSxHQUFHLEtBQUssQ0FBQztRQUNyQixDQUFDO1FBQ0QsSUFBSSxRQUFRLEVBQUUsQ0FBQztZQUNYLE9BQU8sWUFBWSxDQUFDO1FBQ3hCLENBQUM7SUFDTCxDQUFDO0lBRU0sS0FBSyxDQUFDLGtCQUFrQixDQUFDLE9BQXlCO1FBQ3JELE1BQU0sUUFBUSxHQUFxQyxFQUFFLENBQUM7UUFDdEQsS0FBSyxNQUFNLEdBQUcsSUFBSSxNQUFNLENBQUMsSUFBSSxDQUFDLE9BQU8sQ0FBQyxFQUFFLENBQUM7WUFDckMsSUFBSSxHQUFHLEtBQUssVUFBVSxFQUFFLENBQUM7Z0JBQ3JCLFNBQVM7WUFDYixDQUFDO1lBQ0QsYUFBYTtZQUNiLFFBQVEsQ0FBQyxHQUFHLENBQUMsR0FBRyxNQUFNLElBQUksQ0FBQyxzQkFBc0IsQ0FBQyxHQUE2QixFQUFFLE9BQU8sQ0FBQyxHQUFHLENBQUMsRUFBRSxPQUFPLENBQUMsQ0FBQztRQUM1RyxDQUFDO1FBQ0QsT0FBTyxRQUFRLENBQUM7SUFDcEIsQ0FBQztJQUVNLEtBQUssQ0FBQyxzQkFBc0IsQ0FBQyxHQUEyQixFQUFFLEtBQVUsRUFBRSxPQUF5QjtRQUNsRyxlQUFlO1FBQ2YsTUFBTSxHQUFHLEdBQUcsTUFBTSxJQUFBLHVEQUE0QixFQUFDLEdBQUcsRUFBRSxLQUFLLEVBQUUsT0FBTyxDQUFDLENBQUM7UUFDcEUsSUFBSSxHQUFHLEVBQUUsQ0FBQztZQUNOLE9BQU8sR0FBRyxDQUFDO1FBQ2YsQ0FBQztRQUNELE1BQU0sTUFBTSxHQUFHLElBQUksQ0FBQywwQkFBMEIsQ0FBQyxHQUFHLEVBQUUsT0FBTyxDQUFDLENBQUM7UUFDN0QsSUFBSSxDQUFDLE1BQU0sRUFBRSxDQUFDO1lBQ1YsT0FBTztnQkFDSCxRQUFRLEVBQUUsS0FBSztnQkFDZixLQUFLLEVBQUUsRUFBRTtnQkFDVCxLQUFLLEVBQUUsT0FBTzthQUNqQixDQUFDO1FBQ04sQ0FBQztRQUVELE1BQU0sS0FBSyxHQUFHLE1BQU0sb0NBQWdCLENBQUMsS0FBSyxDQUN0QyxLQUFLLEVBQ0wsTUFBTSxDQUFDLFdBQVksRUFDbkIsT0FBTyxFQUNQLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxPQUFPLENBQUMsUUFBb0IsQ0FBQyxJQUFJLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxPQUFPLENBQUMsUUFBb0IsQ0FBQyxDQUFDLEdBQUcsQ0FBQyxFQUFFLFNBQVMsSUFBSSxDQUFDLE9BQU8sQ0FBQyxRQUFRLEdBQUcsT0FBTyxDQUFDLFFBQVEsQ0FBQyxDQUMxSyxDQUFDO1FBQ0YsT0FBTztZQUNILEtBQUs7WUFDTCxRQUFRLEVBQUUsS0FBSyxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxLQUFLO1lBQ3hDLEtBQUssRUFBRSxNQUFNLENBQUMsV0FBVyxJQUFJLE9BQU87U0FDdkMsQ0FBQztJQUNOLENBQUM7SUFFRDs7O09BR0c7SUFDSyxLQUFLLENBQUMsa0JBQWtCLENBQUMsT0FBeUI7UUFDdEQsSUFBSSxPQUFPLE9BQU8sQ0FBQyxRQUFRLEtBQUssUUFBUSxFQUFFLENBQUM7WUFDdkMsT0FBTyxLQUFLLENBQUM7UUFDakIsQ0FBQztRQUNELElBQUksUUFBUSxHQUFHLElBQUksQ0FBQztRQUNwQixLQUFLLE1BQU0sT0FBTyxJQUFJLE1BQU0sQ0FBQyxJQUFJLENBQUMsT0FBTyxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUM7WUFDbEQsTUFBTSxjQUFjLEdBQUcsT0FBTyxDQUFDLFFBQVEsQ0FBQyxPQUFtQixDQUFDLENBQUM7WUFDN0QsSUFBSSxDQUFDLGNBQWMsRUFBRSxDQUFDO2dCQUNsQixTQUFTO1lBQ2IsQ0FBQztZQUVELE1BQU0sV0FBVyxHQUFHLHFCQUFhLENBQUMsU0FBUyxDQUFDLE9BQU8sQ0FBQyxRQUFvQixDQUFDLENBQUMsT0FBTyxDQUFDLENBQUM7WUFDbkYsSUFBSSxDQUFDLFdBQVcsSUFBSSxDQUFDLFdBQVcsQ0FBQyxPQUFPLEVBQUUsQ0FBQztnQkFDdkMsU0FBUztZQUNiLENBQUM7WUFDRCxLQUFLLE1BQU0sR0FBRyxJQUFJLE1BQU0sQ0FBQyxJQUFJLENBQUMsY0FBYyxDQUFDLEVBQUUsQ0FBQztnQkFDNUMsSUFBSSxDQUFDLFdBQVcsQ0FBQyxPQUFPLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxXQUFXLENBQUMsT0FBTyxDQUFDLEdBQUcsQ0FBQyxDQUFDLFdBQVcsRUFBRSxDQUFDO29CQUNyRSxTQUFTO2dCQUNiLENBQUM7Z0JBQ0QsYUFBYTtnQkFDYixNQUFNLEtBQUssR0FBUSxjQUFjLENBQUMsR0FBRyxDQUFDLENBQUM7Z0JBQ3ZDLE1BQU0sS0FBSyxHQUFHLE1BQU0sb0NBQWdCLENBQUMsS0FBSyxDQUN0QyxLQUFLLEVBQ0wsV0FBVyxDQUFDLE9BQU8sQ0FBQyxHQUFHLENBQUMsQ0FBQyxXQUFZLEVBQ3JDLE9BQU8sRUFDUCxxQkFBYSxDQUFDLGtCQUFrQixDQUFDLE9BQU8sQ0FBQyxRQUFvQixDQUFDLENBQUMsR0FBRyxDQUFDLEVBQUUsU0FBUyxJQUFJLENBQUMsT0FBTyxDQUFDLFFBQVEsR0FBRyxPQUFPLENBQUMsQ0FDakgsQ0FBQztnQkFDRixJQUFJLENBQUMsS0FBSyxFQUFFLENBQUM7b0JBQ1QsU0FBUztnQkFDYixDQUFDO2dCQUNELElBQUksVUFBVSxHQUFHLDZCQUFTLENBQUMscUJBQXFCLENBQUMsT0FBTyxFQUFFLFdBQVcsQ0FBQyxPQUFPLENBQUMsR0FBRyxDQUFDLENBQUMsT0FBTyxDQUFDLENBQUM7Z0JBQzVGLGdCQUFnQjtnQkFDaEIsSUFBSSxVQUFVLEVBQUUsQ0FBQztvQkFDYixVQUFVLEdBQUcsQ0FBQyxDQUFDLE1BQU0sb0NBQWdCLENBQUMsS0FBSyxDQUN2QyxXQUFXLENBQUMsT0FBTyxDQUFDLEdBQUcsQ0FBQyxDQUFDLE9BQU8sRUFDaEMsV0FBVyxDQUFDLE9BQU8sQ0FBQyxHQUFHLENBQUMsQ0FBQyxXQUFZLEVBQ3JDLE9BQU8sRUFDUCxxQkFBYSxDQUFDLGtCQUFrQixDQUFDLE9BQU8sQ0FBQyxRQUFvQixDQUFDLENBQUMsR0FBRyxDQUFDLEVBQUUsU0FBUyxJQUFJLENBQUMsT0FBTyxDQUFDLFFBQVEsR0FBRyxPQUFPLENBQUMsQ0FDakgsQ0FBQyxDQUFDO2dCQUNQLENBQUM7Z0JBQ0QsTUFBTSxXQUFXLEdBQWlCLFdBQVcsQ0FBQyxPQUFPLENBQUMsR0FBRyxDQUFDLENBQUMsV0FBVyxJQUFJLE9BQU8sQ0FBQztnQkFDbEYsTUFBTSxNQUFNLEdBQUcsQ0FBQyxPQUFPLEtBQUssS0FBSyxRQUFRLElBQUksY0FBSSxDQUFDLGFBQWEsQ0FBQyxLQUFLLENBQUMsQ0FBQyxJQUFJLEtBQUssQ0FBQztnQkFFakYsSUFBSSxDQUFDLFVBQVUsSUFBSSxXQUFXLEtBQUssT0FBTyxFQUFFLENBQUM7b0JBQ3pDLE9BQU8sQ0FBQyxLQUFLLENBQUMsY0FBSSxDQUFDLENBQUMsQ0FBQyw0QkFBNEIsRUFBRTt3QkFDL0MsR0FBRyxFQUFFLG9CQUFvQixPQUFPLElBQUksR0FBRyxFQUFFO3dCQUN6QyxLQUFLLEVBQUUsSUFBSSxDQUFDLFNBQVMsQ0FBQyxLQUFLLENBQUM7d0JBQzVCLEtBQUssRUFBRSxNQUFNO3FCQUNoQixDQUFDLENBQUMsQ0FBQztvQkFDSixRQUFRLEdBQUcsS0FBSyxDQUFDO29CQUNqQixTQUFTO2dCQUNiLENBQUM7cUJBQU0sQ0FBQztvQkFDSixNQUFNLFdBQVcsR0FBRyxDQUFDLFdBQVcsS0FBSyxPQUFPLElBQUksb0JBQVUsQ0FBQyxXQUFXLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxXQUFXLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQztvQkFDaEcsdUJBQXVCO29CQUN2QixvQkFBVSxDQUFDLFdBQVcsQ0FBQyxDQUFDLGNBQUksQ0FBQyxDQUFDLENBQUMsMENBQTBDLEVBQUU7d0JBQ3ZFLEdBQUcsRUFBRSxvQkFBb0IsT0FBTyxJQUFJLEdBQUcsRUFBRTt3QkFDekMsS0FBSyxFQUFFLElBQUksQ0FBQyxTQUFTLENBQUMsS0FBSyxDQUFDO3dCQUM1QixLQUFLLEVBQUUsTUFBTTt3QkFDYixRQUFRLEVBQUUsSUFBSSxDQUFDLFNBQVMsQ0FBQyxXQUFXLENBQUMsT0FBTyxDQUFDLEdBQUcsQ0FBQyxDQUFDLE9BQU8sQ0FBQztxQkFDN0QsQ0FBQyxDQUFDLENBQUM7b0JBQ0osZ0JBQU0sQ0FBQyxHQUFHLENBQUMsY0FBYyxFQUFFLEdBQUcsRUFBRSxXQUFXLENBQUMsT0FBTyxDQUFDLEdBQUcsQ0FBQyxDQUFDLE9BQU8sQ0FBQyxDQUFDO2dCQUN0RSxDQUFDO1lBQ0wsQ0FBQztRQUNMLENBQUM7UUFFRCxPQUFPLFFBQVEsQ0FBQztJQUNwQixDQUFDO0lBRU0scUJBQXFCLENBQUMsUUFBMkI7UUFDcEQsTUFBTSxtQkFBbUIsR0FBRyxJQUFJLENBQUMsaUJBQWlCLENBQUMsUUFBUSxDQUFDLENBQUM7UUFDN0QsT0FBTyxDQUFDLENBQUMsTUFBTSxDQUFDLE1BQU0sQ0FBQyxtQkFBbUIsQ0FBQyxDQUFDLElBQUksQ0FBQyxDQUFDLE1BQU0sRUFBRSxFQUFFLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxDQUFDLFNBQVMsQ0FBQyxFQUFFLENBQUMsU0FBUyxDQUFDLG9CQUFvQixLQUFLLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQztJQUN2SSxDQUFDO0lBRUQ7OztPQUdHO0lBQ0ksS0FBSyxDQUFDLG9CQUFvQixDQUE4QixRQUFXO1FBQ3RFLE1BQU0sT0FBTyxHQUFHLE1BQU0sd0JBQWEsQ0FBQyxVQUFVLENBQW1CLGFBQWEsUUFBUSxFQUFFLENBQUMsQ0FBQztRQUMxRixNQUFNLGFBQWEsR0FBRyxNQUFNLHdCQUFhLENBQUMsVUFBVSxDQUFzQixRQUFRLENBQUMsQ0FBQztRQUNwRixhQUFhLENBQUMsUUFBUSxHQUFHLFFBQVEsQ0FBQztRQUNsQyxhQUFhLENBQUMsVUFBVSxHQUFHLFFBQVEsQ0FBQztRQUNwQyxPQUFPLE1BQU0sQ0FBQyxNQUFNLENBQUMsYUFBYSxFQUFFLE9BQU8sQ0FBQyxDQUFDO0lBQ2pELENBQUM7SUFFTSx5QkFBeUI7UUFDNUIsTUFBTSxNQUFNLEdBQTJDLEVBQUUsQ0FBQztRQUMxRCxNQUFNLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxjQUFjLENBQUMsQ0FBQyxPQUFPLENBQUMsQ0FBQyxRQUFRLEVBQUUsRUFBRTtZQUNsRCxNQUFNLENBQUMsUUFBUSxDQUFDLEdBQUc7Z0JBQ2YsSUFBSSxFQUFFLElBQUksQ0FBQyxjQUFjLENBQUMsUUFBUSxDQUFDLENBQUMsSUFBSTtnQkFDeEMscUJBQXFCLEVBQUUsSUFBSSxDQUFDLGNBQWMsQ0FBQyxRQUFRLENBQUMsQ0FBQyxPQUFPO2FBQy9ELENBQUM7UUFDTixDQUFDLENBQUMsQ0FBQztRQUNILE9BQU8sTUFBTSxDQUFDO0lBQ2xCLENBQUM7SUFFTSxtQkFBbUI7UUFDdEIsT0FBTztZQUNILE1BQU0sRUFBRSxNQUFNLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxjQUFjLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxRQUFRLEVBQUUsRUFBRSxDQUFDLG1DQUFlLENBQUMsUUFBUSxDQUFDLFFBQW9CLENBQUMsQ0FBQztZQUM3RyxNQUFNLEVBQUUsSUFBSSxDQUFDLGNBQWM7U0FDOUIsQ0FBQztJQUNOLENBQUM7SUFFRDs7OztPQUlHO0lBQ0ksMEJBQTBCLENBQUMsUUFBMkIsRUFBRSxRQUFnQjtRQUMzRSxNQUFNLFlBQVksR0FBRyxJQUFJLENBQUMsaUJBQWlCLENBQUMsUUFBUSxDQUFDLENBQUM7UUFDdEQsSUFBSSxDQUFDLFlBQVksRUFBRSxDQUFDO1lBQ2hCLE9BQU8sSUFBSSxDQUFDO1FBQ2hCLENBQUM7UUFDRCxNQUFNLFlBQVksR0FBRyxJQUFJLENBQUMsd0JBQXdCLENBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxZQUFZLENBQUMsQ0FBQyxDQUFDO1FBQzlFLEtBQUssTUFBTSxPQUFPLElBQUksWUFBWSxFQUFFLENBQUM7WUFDakMsTUFBTSxLQUFLLEdBQUcsWUFBWSxDQUFDLE9BQU8sQ0FBQyxDQUFDLElBQUksQ0FBQyxDQUFDLElBQXFCLEVBQUUsRUFBRSxDQUFDLElBQUksQ0FBQyxJQUFJLEtBQUssUUFBUSxDQUFDLENBQUM7WUFDNUYsSUFBSSxLQUFLLEVBQUUsQ0FBQztnQkFDUixPQUFPLEtBQUssQ0FBQztZQUNqQixDQUFDO1FBQ0wsQ0FBQztRQUNELE9BQU8sSUFBSSxDQUFDO0lBQ2hCLENBQUM7SUFFRDs7OztPQUlHO0lBQ0ssd0JBQXdCLENBQUMsUUFBa0I7UUFDL0MsT0FBTyxRQUFRLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsRUFBRSxFQUFFO1lBQzFCLDBCQUEwQjtZQUMxQixJQUFJLENBQUMsNkJBQVMsQ0FBQyxRQUFRLENBQUMsQ0FBQyxDQUFDLElBQUksNkJBQVMsQ0FBQyxRQUFRLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztnQkFDbEQsT0FBTyxDQUFDLENBQUM7WUFDYixDQUFDO2lCQUFNLElBQUksNkJBQVMsQ0FBQyxRQUFRLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyw2QkFBUyxDQUFDLFFBQVEsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO2dCQUN6RCxPQUFPLENBQUMsQ0FBQyxDQUFDO1lBQ2QsQ0FBQztZQUNELE9BQU8sSUFBSSxDQUFDLGFBQWEsQ0FBQyxDQUFDLENBQUMsR0FBRyxJQUFJLENBQUMsYUFBYSxDQUFDLENBQUMsQ0FBQyxDQUFDO1FBQ3pELENBQUMsQ0FBQyxDQUFDO0lBQ1AsQ0FBQztJQUVEOzs7T0FHRztJQUNJLFlBQVksQ0FBQyxRQUEyQjtRQUMzQywyQkFBMkI7UUFDM0IsTUFBTSxNQUFNLEdBQW9CO1lBQzVCLFlBQVksRUFBRSxFQUFFO1lBQ2hCLEtBQUssRUFBRSxFQUFFO1NBQ1osQ0FBQztRQUNGLE1BQU0sQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLGVBQWUsQ0FBQyxRQUFRLENBQUMsQ0FBQyxDQUFDLE9BQU8sQ0FBQyxDQUFDLE9BQU8sRUFBRSxFQUFFO1lBQzVELE1BQU0sQ0FBQyxLQUFLLENBQUMsT0FBTyxDQUFDLEdBQUc7Z0JBQ3BCLElBQUksRUFBRSxJQUFJLENBQUMsZUFBZSxDQUFDLFFBQVEsQ0FBQyxDQUFDLE9BQU8sQ0FBQztnQkFDN0MsUUFBUSxFQUFFLE9BQU8sS0FBSyxRQUFRO2FBQ2pDLENBQUM7UUFDTixDQUFDLENBQUMsQ0FBQztRQUNILE1BQU0sQ0FBQyxZQUFZLEdBQUcsSUFBSSxDQUFDLHdCQUF3QixDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsTUFBTSxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUM7UUFDL0UsT0FBTyxNQUFNLENBQUM7SUFDbEIsQ0FBQztJQUVNLHNCQUFzQixDQUFDLFFBQWdCO1FBQzFDLE9BQU8sSUFBSSxDQUFDLHNCQUFzQixDQUFDLElBQUksQ0FBQyxjQUFjLENBQUMsUUFBUSxDQUFDLENBQUMsbUJBQW1CLENBQUMsQ0FBQztJQUMxRixDQUFDO0lBRUQ7Ozs7T0FJRztJQUNJLGdCQUFnQixDQUFDLElBQTZCO1FBQ2pELE1BQU0sUUFBUSxHQUFHLE1BQU0sQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLGFBQWEsQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDO1FBQ3ZELE9BQU87WUFDSCxZQUFZLEVBQUUsSUFBSSxDQUFDLHdCQUF3QixDQUFDLFFBQVEsQ0FBQztZQUNyRCxPQUFPLEVBQUUsSUFBSSxDQUFDLGFBQWEsQ0FBQyxJQUFJLENBQUM7U0FDcEMsQ0FBQztJQUNOLENBQUM7Q0FDSjtBQXppQkQsc0NBeWlCQztBQUVZLFFBQUEsYUFBYSxHQUFHLElBQUksYUFBYSxFQUFFLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgRXZlbnRFbWl0dGVyIGZyb20gJ2V2ZW50cyc7XG5pbXBvcnQgeyBiYXNlbmFtZSwgam9pbiB9IGZyb20gJ3BhdGgnO1xuaW1wb3J0IHsgY2hlY2tCdWlsZENvbW1vbk9wdGlvbnNCeUtleSwgY2hlY2tCdW5kbGVDb21wcmVzc2lvblNldHRpbmcgfSBmcm9tICcuLi9zaGFyZS9jb21tb24tb3B0aW9ucy12YWxpZGF0b3InO1xuaW1wb3J0IHsgTkFUSVZFX1BMQVRGT1JNLCBQTEFURk9STVMgfSBmcm9tICcuLi9zaGFyZS9wbGF0Zm9ybXMtb3B0aW9ucyc7XG5pbXBvcnQgeyB2YWxpZGF0b3IsIHZhbGlkYXRvck1hbmFnZXIgfSBmcm9tICcuLi9zaGFyZS92YWxpZGF0b3ItbWFuYWdlcic7XG5pbXBvcnQgeyBjaGVja0NvbmZpZ0RlZmF1bHQsIGRlZmF1bHRNZXJnZSwgZGVmYXVsdHNEZWVwLCBnZXRPcHRpb25zRGVmYXVsdCwgcmVzb2x2ZVRvUmF3IH0gZnJvbSAnLi4vc2hhcmUvdXRpbHMnO1xuaW1wb3J0IHsgUGxhdGZvcm0sIElEaXNwbGF5T3B0aW9ucywgSUJ1aWxkVGFza09wdGlvbiwgSUNvbnNvbGVUeXBlIH0gZnJvbSAnLi4vQHR5cGVzJztcbmltcG9ydCB7IElJbnRlcm5hbEJ1aWxkUGx1Z2luQ29uZmlnLCBJUGxhdGZvcm1CdWlsZFBsdWdpbkNvbmZpZywgUGxhdGZvcm1CdW5kbGVDb25maWcsIElCdWlsZFN0YWdlSXRlbSwgQnVpbGRDaGVja1Jlc3VsdCwgQnVpbGRUZW1wbGF0ZUNvbmZpZywgSUNvbmZpZ0dyb3Vwc0luZm8sIElQbGF0Zm9ybUNvbmZpZywgSVRleHR1cmVDb21wcmVzc0NvbmZpZywgSUJ1aWxkSG9va3NJbmZvLCBJQnVpbGRDb21tYW5kT3B0aW9uLCBNYWtlUmVxdWlyZWQsIElCdWlsZGVyQ29uZmlnSXRlbSwgSVBsYXRmb3JtUmVnaXN0ZXJJbmZvLCBJUGx1Z2luUmVnaXN0ZXJJbmZvLCBJUGFja2FnZVJlZ2lzdGVySW5mbywgSUJ1aWxkZXJSZWdpc3RlckluZm8gfSBmcm9tICcuLi9AdHlwZXMvcHJvdGVjdGVkJztcbmltcG9ydCBVdGlscyBmcm9tICcuLi8uLi9iYXNlL3V0aWxzJztcbmltcG9ydCBpMThuIGZyb20gJy4uLy4uL2Jhc2UvaTE4bic7XG5pbXBvcnQgbG9kYXNoIGZyb20gJ2xvZGFzaCc7XG5pbXBvcnQgeyBjb25maWdHcm91cHMgfSBmcm9tICcuLi9zaGFyZS90ZXh0dXJlLWNvbXByZXNzJztcbmltcG9ydCB7IG5ld0NvbnNvbGUgfSBmcm9tICcuLi8uLi9iYXNlL2NvbnNvbGUnO1xuaW1wb3J0IGJ1aWxkZXJDb25maWcsIHsgY29tbW9uT3B0aW9uQ29uZmlncyB9IGZyb20gJy4uL3NoYXJlL2J1aWxkZXItY29uZmlnJztcbmltcG9ydCB7IEdsb2JhbFBhdGhzIH0gZnJvbSAnLi4vLi4vLi4vZ2xvYmFsJztcbmltcG9ydCB7IGV4aXN0c1N5bmMsIHJlYWRkaXJTeW5jIH0gZnJvbSAnZnMnO1xuaW1wb3J0IHV0aWxzIGZyb20gJy4uLy4uL2Jhc2UvdXRpbHMnO1xuaW1wb3J0IHsgcmVhZEpTT05TeW5jIH0gZnJvbSAnZnMtZXh0cmEnO1xuXG5leHBvcnQgaW50ZXJmYWNlIEludGVybmFsUGFja2FnZUluZm8ge1xuICAgIG5hbWU6IHN0cmluZzsgLy8g5o+S5Lu25ZCNXG4gICAgcGF0aDogc3RyaW5nOyAvLyDmj5Lku7bot6/lvoRcbiAgICBidWlsZFBhdGg6IHN0cmluZzsgLy8g5rOo5YaM5Yiw5p6E5bu655qE5YWl5Y+jXG4gICAgZG9jPzogc3RyaW5nOyAvLyDmj5Lku7bms6jlhozliLDmnoTlu7rpnaLmnb/kuIrvvIzmmL7npLrnmoTmlofmoaPlhaXlj6NcbiAgICBkaXNwbGF5TmFtZT86IHN0cmluZzsgLy8g5o+S5Lu255qE5pi+56S65ZCN56ewXG4gICAgdmVyc2lvbjogc3RyaW5nOyAvLyDniYjmnKzlj7dcbn1cblxudHlwZSBJQ3VzdG9tQXNzZXRIYW5kbGVyVHlwZSA9ICdjb21wcmVzc1RleHR1cmVzJztcbnR5cGUgSUFzc2V0SGFuZGxlcnMgPSBSZWNvcmQ8SUN1c3RvbUFzc2V0SGFuZGxlclR5cGUsIFJlY29yZDxzdHJpbmcsIEZ1bmN0aW9uPj47XG4vLyDlr7nlpJbmlK/mjIHnmoTlr7nlpJblhazlvIDnmoTotYTmupDlpITnkIbmlrnms5XmsYfmgLtcbmNvbnN0IEN1c3RvbUFzc2V0SGFuZGxlclR5cGVzOiBJQ3VzdG9tQXNzZXRIYW5kbGVyVHlwZVtdID0gWydjb21wcmVzc1RleHR1cmVzJ107XG5cbmNvbnN0IHBsdWdpblJvb3RzID0gW1xuICAgIGpvaW4oX19kaXJuYW1lLCAnLi4vcGxhdGZvcm1zJyksXG4gICAgam9pbihHbG9iYWxQYXRocy53b3Jrc3BhY2UsICdwYWNrYWdlcy9wbGF0Zm9ybXMnKSxcbl07XG5cbmZ1bmN0aW9uIGdldFJlZ2lzdGVySW5mbyhyb290OiBzdHJpbmcsIGRpck5hbWU6IHN0cmluZykgOiBJUGxhdGZvcm1SZWdpc3RlckluZm8gfCBudWxsIHtcbiAgICBjb25zdCBwYWNrYWdlSlNPTlBhdGggPSBqb2luKHJvb3QsICdwYWNrYWdlLmpzb24nKTtcbiAgICBpZiAoZXhpc3RzU3luYyhwYWNrYWdlSlNPTlBhdGgpKSB7XG4gICAgICAgIGNvbnN0IHBhY2thZ2VKU09OID0gcmVxdWlyZShwYWNrYWdlSlNPTlBhdGgpO1xuICAgICAgICBjb25zdCBidWlsZGVyOiBJUGFja2FnZVJlZ2lzdGVySW5mbyA9IHBhY2thZ2VKU09OLmNvbnRyaWJ1dGVzLmJ1aWxkZXI7XG4gICAgICAgIGlmICghYnVpbGRlci5yZWdpc3Rlcikge1xuICAgICAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgIHBsYXRmb3JtOiBidWlsZGVyLnBsYXRmb3JtLFxuICAgICAgICAgICAgaG9va3M6IGJ1aWxkZXIuaG9va3MgPyBqb2luKHJvb3QsIGJ1aWxkZXIuaG9va3MpIDogdW5kZWZpbmVkLFxuICAgICAgICAgICAgY29uZmlnOiByZXF1aXJlKGpvaW4ocm9vdCwgYnVpbGRlci5jb25maWcpKS5kZWZhdWx0LFxuICAgICAgICAgICAgcGF0aDogcm9vdCxcbiAgICAgICAgICAgIHR5cGU6ICdyZWdpc3RlcicsXG4gICAgICAgIH07XG4gICAgfVxuXG4gICAgaWYgKHV0aWxzLlBhdGguY29udGFpbnMoR2xvYmFsUGF0aHMud29ya3NwYWNlLCByb290KSkge1xuICAgICAgICBpZiAoUExBVEZPUk1TLmluY2x1ZGVzKGRpck5hbWUpKSB7XG4gICAgICAgICAgICByZXR1cm4ge1xuICAgICAgICAgICAgICAgIHBsYXRmb3JtOiBiYXNlbmFtZShyb290KSxcbiAgICAgICAgICAgICAgICBwYXRoOiByb290LFxuICAgICAgICAgICAgICAgIGNvbmZpZzogcmVxdWlyZShqb2luKHJvb3QsICdjb25maWcnKSkuZGVmYXVsdCxcbiAgICAgICAgICAgICAgICBob29rczogam9pbihyb290LCAnaG9va3MnKSxcbiAgICAgICAgICAgICAgICB0eXBlOiAncmVnaXN0ZXInLFxuICAgICAgICAgICAgfTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gbnVsbDtcbiAgICB9XG5cbiAgICB0aHJvdyBuZXcgRXJyb3IoYENhbiBub3QgZmluZCBwYWNrYWdlLmpzb24gaW4gcm9vdDogJHtyb290fWApO1xufVxuXG5hc3luYyBmdW5jdGlvbiBzY2FuUGx1Z2luUm9vdChyb290OiBzdHJpbmcpOiBQcm9taXNlPElQbGF0Zm9ybVJlZ2lzdGVySW5mb1tdPntcbiAgICBjb25zdCBkaXJOYW1lcyA9IHJlYWRkaXJTeW5jKHJvb3QpO1xuICAgIGNvbnN0IHJlczogSVBsYXRmb3JtUmVnaXN0ZXJJbmZvW10gPSBbXTtcbiAgICBmb3IgKGNvbnN0IGRpck5hbWUgb2YgZGlyTmFtZXMpIHtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGNvbnN0IHJlZ2lzdGVySW5mbyA9IGF3YWl0IGdldFJlZ2lzdGVySW5mbyhqb2luKHJvb3QsIGRpck5hbWUpLCBkaXJOYW1lKTtcbiAgICAgICAgICAgIHJlZ2lzdGVySW5mbyAmJiByZXMucHVzaChyZWdpc3RlckluZm8pO1xuICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcihlcnJvcik7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKGBSZWdpc3RlciBwbGF0Zm9ybSBwYWNrYWdlIGZhaWxlZCBpbiByb290OiAke3Jvb3R9YCk7XG4gICAgICAgIH1cbiAgICB9XG4gICAgcmV0dXJuIHJlcztcbn1cblxuZXhwb3J0IGNsYXNzIFBsdWdpbk1hbmFnZXIgZXh0ZW5kcyBFdmVudEVtaXR0ZXIge1xuICAgIC8vIOW5s+WPsOmAiemhueS/oeaBr1xuICAgIHB1YmxpYyBidW5kbGVDb25maWdzOiBSZWNvcmQ8c3RyaW5nLCBQbGF0Zm9ybUJ1bmRsZUNvbmZpZz4gPSB7fTtcbiAgICBwdWJsaWMgY29tbW9uT3B0aW9uQ29uZmlnOiBSZWNvcmQ8c3RyaW5nLCBSZWNvcmQ8c3RyaW5nLCBJQnVpbGRlckNvbmZpZ0l0ZW0gICYgeyB2ZXJpZnlLZXk6IHN0cmluZyB9Pj4gPSB7fTtcbiAgICBwdWJsaWMgcGtnT3B0aW9uQ29uZmlnczogUmVjb3JkPHN0cmluZywgUmVjb3JkPHN0cmluZywgSURpc3BsYXlPcHRpb25zPj4gPSB7fTtcbiAgICBwdWJsaWMgcGxhdGZvcm1Db25maWc6IFJlY29yZDxzdHJpbmcsIElQbGF0Zm9ybUNvbmZpZz4gPSB7fTtcbiAgICBwdWJsaWMgYnVpbGRUZW1wbGF0ZUNvbmZpZ01hcDogUmVjb3JkPHN0cmluZywgQnVpbGRUZW1wbGF0ZUNvbmZpZz4gPSB7fTtcbiAgICBwdWJsaWMgY29uZmlnTWFwOiBSZWNvcmQ8c3RyaW5nLCBSZWNvcmQ8c3RyaW5nLCBJSW50ZXJuYWxCdWlsZFBsdWdpbkNvbmZpZz4+OyAvLyDlrZjlgqjms6jlhaXov5vmnaXnmoQgY29uZmlnXG4gICAgLy8g5a2Y5YKo5rOo5YaM6L+b5p2l55qE77yM5bim5pyJIGhvb2tzIOeahOaPkuS7tui3r+W+hO+8jFtwa2dOYW1lXVtwbGF0Zm9ybV06IGhvb2tzXG4gICAgcHJpdmF0ZSBidWlsZGVyUGF0aHNNYXA6IFJlY29yZDxzdHJpbmcsIFJlY29yZDxzdHJpbmcsIHN0cmluZz4+ID0ge307XG4gICAgcHJpdmF0ZSBjdXN0b21CdWlsZFN0YWdlc01hcDoge1xuICAgICAgICBbcGtnTmFtZTogc3RyaW5nXToge1xuICAgICAgICAgICAgW3BsYXRmb3JtOiBzdHJpbmddOiBJQnVpbGRTdGFnZUl0ZW1bXTtcbiAgICAgICAgfTtcbiAgICB9ID0ge307XG4gICAgcHJvdGVjdGVkIGN1c3RvbUJ1aWxkU3RhZ2VzOiBSZWNvcmQ8c3RyaW5nLCB7XG4gICAgICAgIFtwa2dOYW1lOiBzdHJpbmddOiBJQnVpbGRTdGFnZUl0ZW1bXTtcbiAgICB9PjtcblxuICAgIC8vIOWtmOWCqOazqOWGjOi/m+adpeeahO+8jOW4puaciSBhc3NldEhhbmRsZXJzIOmFjee9rueahOS4gOS6m+aWueazlSBbSUN1c3RvbUFzc2V0SGFuZGxlclR5cGVdW3BrZ05hbWVdOiBGdW5jdGlvblxuICAgIHByaXZhdGUgYXNzZXRIYW5kbGVycyA9IHt9IGFzIElBc3NldEhhbmRsZXJzO1xuICAgIC8vIOWtmOWCqOaPkuS7tuS8mOWFiOe6p++8iFRPRE8g55uu5YmN5LyY5YWI57qn6K6w5b2V5ZyoIGNvbmZpZyDlhoXvvIzpkojlr7nkuI3lkIzlubPlj7Dlj6/og73mnInkuI3lkIznmoTkvJjlhYjnuqfvvIlcbiAgICBwcm90ZWN0ZWQgcmVhZG9ubHkgcGtnUHJpb3JpdGllczogUmVjb3JkPHN0cmluZywgbnVtYmVyPiA9IHt9O1xuXG4gICAgLy8g6K6w5b2V5bey5rOo5YaM55qE5o+S5Lu25ZCN56ewXG4gICAgcHVibGljIHBhY2thZ2VSZWdpc3RlckluZm86IE1hcDxzdHJpbmcsIEludGVybmFsUGFja2FnZUluZm8+ID0gbmV3IE1hcCgpO1xuXG4gICAgcHJpdmF0ZSBwbGF0Zm9ybVJlZ2lzdGVySW5mb1Bvb2w6IE1hcDxzdHJpbmcsIElQbGF0Zm9ybVJlZ2lzdGVySW5mbz4gPSBuZXcgTWFwKCk7XG5cbiAgICBjb25zdHJ1Y3RvcigpIHtcbiAgICAgICAgc3VwZXIoKTtcbiAgICAgICAgY29uc3QgY29tcHNNYXA6IGFueSA9IHt9O1xuICAgICAgICB0aGlzLnBrZ09wdGlvbkNvbmZpZ3MgPSBjb21wc01hcDtcbiAgICAgICAgdGhpcy5jb25maWdNYXAgPSBKU09OLnBhcnNlKEpTT04uc3RyaW5naWZ5KGNvbXBzTWFwKSk7XG4gICAgICAgIHRoaXMuY3VzdG9tQnVpbGRTdGFnZXMgPSBKU09OLnBhcnNlKEpTT04uc3RyaW5naWZ5KGNvbXBzTWFwKSk7XG4gICAgICAgIEN1c3RvbUFzc2V0SGFuZGxlclR5cGVzLmZvckVhY2goKGhhbmRsZXJOYW1lKSA9PiB7XG4gICAgICAgICAgICB0aGlzLmFzc2V0SGFuZGxlcnNbaGFuZGxlck5hbWVdID0ge307XG4gICAgICAgIH0pO1xuICAgIH1cblxuICAgIGFzeW5jIGluaXQoKSB7XG4gICAgICAgIGZvciAoY29uc3Qgcm9vdCBvZiBwbHVnaW5Sb290cykge1xuICAgICAgICAgICAgaWYgKCFleGlzdHNTeW5jKHJvb3QpKSB7XG4gICAgICAgICAgICAgICAgY29udGludWU7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBjb25zdCBpbmZvcyA9IGF3YWl0IHNjYW5QbHVnaW5Sb290KHJvb3QpO1xuICAgICAgICAgICAgZm9yIChjb25zdCBpbmZvIG9mIGluZm9zKSB7XG4gICAgICAgICAgICAgICAgdGhpcy5wbGF0Zm9ybVJlZ2lzdGVySW5mb1Bvb2wuc2V0KGluZm8ucGxhdGZvcm0sIGluZm8pO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHVibGljIGFzeW5jIHJlZ2lzdGVyQWxsUGxhdGZvcm0oKSB7XG4gICAgICAgIGZvciAoY29uc3QgcGxhdGZvcm0gb2YgdGhpcy5wbGF0Zm9ybVJlZ2lzdGVySW5mb1Bvb2wua2V5cygpKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIGF3YWl0IHRoaXMucmVnaXN0ZXIocGxhdGZvcm0pO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKGVycm9yKTtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKGByZWdpc3RlciBwbGF0Zm9ybSAke3BsYXRmb3JtfSBmYWlsZWQhYCk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICBwdWJsaWMgYXN5bmMgcmVnaXN0ZXIocGxhdGZvcm06IHN0cmluZykge1xuICAgICAgICBpZiAodGhpcy5wbGF0Zm9ybUNvbmZpZ1twbGF0Zm9ybV0pIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZGVidWcoYHBsYXRmb3JtICR7cGxhdGZvcm19IGhhcyByZWdpc3RlciBhbHJlYWR5IWApO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG4gICAgICAgIGNvbnN0IGluZm8gPSB0aGlzLnBsYXRmb3JtUmVnaXN0ZXJJbmZvUG9vbC5nZXQocGxhdGZvcm0pO1xuICAgICAgICBpZiAoIWluZm8pIHtcbiAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgQ2FuIG5vdCBmaW5kIHBsYXRmb3JtIHJlZ2lzdGVyIGluZm8gZm9yICR7cGxhdGZvcm19YCk7XG4gICAgICAgIH1cbiAgICAgICAgYXdhaXQgdGhpcy5yZWdpc3RlclBsYXRmb3JtKGluZm8pO1xuICAgICAgICBhd2FpdCB0aGlzLmludGVybmFsUmVnaXN0ZXIoaW5mbyk7XG4gICAgICAgIGNvbnNvbGUubG9nKGByZWdpc3RlciBwbGF0Zm9ybSAke3BsYXRmb3JtfSBzdWNjZXNzIWApO1xuICAgIH1cblxuICAgIHB1YmxpYyBjaGVja1BsYXRmb3JtKHBsYXRmb3JtOiBzdHJpbmcpIHtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIHJldHVybiAhIXBsYXRmb3JtICYmICEhdGhpcy5wbGF0Zm9ybUNvbmZpZ1twbGF0Zm9ybV0ucGxhdGZvcm1UeXBlO1xuICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgcmV0dXJuIGZhbHNlO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBhc3luYyByZWdpc3RlclBsYXRmb3JtKHJlZ2lzdGVySW5mbzogSVBsYXRmb3JtUmVnaXN0ZXJJbmZvKSB7XG4gICAgICAgIGNvbnN0IHsgcGxhdGZvcm0sIGNvbmZpZyB9ID0gcmVnaXN0ZXJJbmZvO1xuICAgICAgICBpZiAodGhpcy5wbGF0Zm9ybUNvbmZpZ1twbGF0Zm9ybV0pIHtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoYHBsYXRmb3JtICR7cGxhdGZvcm19IGhhcyByZWdpc3RlciBhbHJlYWR5IWApO1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG4gICAgICAgIHRoaXMuY29uZmlnTWFwW3BsYXRmb3JtXSA9IHt9O1xuICAgICAgICB0aGlzLnBsYXRmb3JtQ29uZmlnW3BsYXRmb3JtXSA9IHt9IGFzIElQbGF0Zm9ybUNvbmZpZztcbiAgICAgICAgaWYgKGNvbmZpZy5hc3NldEJ1bmRsZUNvbmZpZykge1xuICAgICAgICAgICAgdGhpcy5idW5kbGVDb25maWdzW3BsYXRmb3JtXSA9IE9iamVjdC5hc3NpZ24odGhpcy5idW5kbGVDb25maWdzW3BsYXRmb3JtXSB8fCB7fSwge1xuICAgICAgICAgICAgICAgIHBsYXRmb3JtVHlwZTogY29uZmlnLmFzc2V0QnVuZGxlQ29uZmlnLnBsYXRmb3JtVHlwZSxcbiAgICAgICAgICAgICAgICBzdXBwb3J0T3B0aW9uczoge1xuICAgICAgICAgICAgICAgICAgICBjb21wcmVzc2lvblR5cGU6IGNvbmZpZy5hc3NldEJ1bmRsZUNvbmZpZy5zdXBwb3J0ZWRDb21wcmVzc2lvblR5cGVzLFxuICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfVxuICAgICAgICAvLyDms6jlhozljovnvKnnurnnkIbphY3nva7vvIzpnIDopoHlnKjlubPlj7DliZTpmaTkuYvliY1cbiAgICAgICAgaWYgKHR5cGVvZiBjb25maWcudGV4dHVyZUNvbXByZXNzQ29uZmlnID09PSAnb2JqZWN0Jykge1xuICAgICAgICAgICAgY29uc3QgY29uZmlnR3JvdXBzSW5mbzogSUNvbmZpZ0dyb3Vwc0luZm8gPSBjb25maWdHcm91cHNbY29uZmlnLnRleHR1cmVDb21wcmVzc0NvbmZpZy5wbGF0Zm9ybVR5cGVdO1xuICAgICAgICAgICAgaWYgKCFjb25maWdHcm91cHNJbmZvKSB7XG4gICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcihgSW52YWxpZCBwbGF0Zm9ybVR5cGUgJHtjb25maWcudGV4dHVyZUNvbXByZXNzQ29uZmlnLnBsYXRmb3JtVHlwZX1gKTtcbiAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgY29uZmlnR3JvdXBzSW5mby5zdXBwb3J0LnJnYiA9IGxvZGFzaC51bmlvbihjb25maWdHcm91cHNJbmZvLnN1cHBvcnQucmdiLCBjb25maWcudGV4dHVyZUNvbXByZXNzQ29uZmlnLnN1cHBvcnQucmdiKTtcbiAgICAgICAgICAgICAgICBjb25maWdHcm91cHNJbmZvLnN1cHBvcnQucmdiYSA9IGxvZGFzaC51bmlvbihjb25maWdHcm91cHNJbmZvLnN1cHBvcnQucmdiYSwgY29uZmlnLnRleHR1cmVDb21wcmVzc0NvbmZpZy5zdXBwb3J0LnJnYmEpO1xuICAgICAgICAgICAgICAgIGlmIChjb25maWdHcm91cHNJbmZvLmRlZmF1bHRTdXBwb3J0KSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbmZpZy50ZXh0dXJlQ29tcHJlc3NDb25maWcuc3VwcG9ydC5yZ2IgPSBsb2Rhc2gudW5pb24oXG4gICAgICAgICAgICAgICAgICAgICAgICBjb25maWcudGV4dHVyZUNvbXByZXNzQ29uZmlnLnN1cHBvcnQucmdiLFxuICAgICAgICAgICAgICAgICAgICAgICAgY29uZmlnR3JvdXBzSW5mby5kZWZhdWx0U3VwcG9ydC5yZ2IsXG4gICAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgICAgIGNvbmZpZy50ZXh0dXJlQ29tcHJlc3NDb25maWcuc3VwcG9ydC5yZ2JhID0gbG9kYXNoLnVuaW9uKFxuICAgICAgICAgICAgICAgICAgICAgICAgY29uZmlnLnRleHR1cmVDb21wcmVzc0NvbmZpZy5zdXBwb3J0LnJnYmEsXG4gICAgICAgICAgICAgICAgICAgICAgICBjb25maWdHcm91cHNJbmZvLmRlZmF1bHRTdXBwb3J0LnJnYmEsXG4gICAgICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICAgICAgdGhpcy5wbGF0Zm9ybUNvbmZpZ1twbGF0Zm9ybV0udGV4dHVyZSA9IGNvbmZpZy50ZXh0dXJlQ29tcHJlc3NDb25maWc7XG4gICAgICAgIH1cbiAgICAgICAgdGhpcy5wbGF0Zm9ybUNvbmZpZ1twbGF0Zm9ybV0ubmFtZSA9IGNvbmZpZy5kaXNwbGF5TmFtZTtcbiAgICAgICAgdGhpcy5wbGF0Zm9ybUNvbmZpZ1twbGF0Zm9ybV0ucGxhdGZvcm1UeXBlID0gKGNvbmZpZyBhcyBJUGxhdGZvcm1CdWlsZFBsdWdpbkNvbmZpZykucGxhdGZvcm1UeXBlO1xuXG4gICAgICAgIGlmIChjb25maWcuYnVpbGRUZW1wbGF0ZUNvbmZpZyAmJiBjb25maWcuYnVpbGRUZW1wbGF0ZUNvbmZpZy50ZW1wbGF0ZXMubGVuZ3RoKSB7XG4gICAgICAgICAgICBjb25zdCBsYWJlbCA9IGNvbmZpZy5kaXNwbGF5TmFtZSB8fCBwbGF0Zm9ybTtcbiAgICAgICAgICAgIHRoaXMucGxhdGZvcm1Db25maWdbcGxhdGZvcm1dLmNyZWF0ZVRlbXBsYXRlTGFiZWwgPSBsYWJlbDtcbiAgICAgICAgICAgIHRoaXMuYnVpbGRUZW1wbGF0ZUNvbmZpZ01hcFtsYWJlbF0gPSBjb25maWcuYnVpbGRUZW1wbGF0ZUNvbmZpZztcbiAgICAgICAgfVxuICAgICAgICBpZiAodGhpcy5idW5kbGVDb25maWdzW3BsYXRmb3JtXSkge1xuICAgICAgICAgICAgdGhpcy5wbGF0Zm9ybUNvbmZpZ1twbGF0Zm9ybV0udHlwZSA9IHRoaXMuYnVuZGxlQ29uZmlnc1twbGF0Zm9ybV0ucGxhdGZvcm1UeXBlO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBhc3luYyBpbnRlcm5hbFJlZ2lzdGVyKHJlZ2lzdGVySW5mbzogSUJ1aWxkZXJSZWdpc3RlckluZm8pOiBQcm9taXNlPHZvaWQ+IHtcbiAgICAgICAgY29uc3QgeyBwbGF0Zm9ybSwgY29uZmlnLCBwYXRoIH0gPSByZWdpc3RlckluZm87XG4gICAgICAgIGlmICghdGhpcy5wbGF0Zm9ybUNvbmZpZ1twbGF0Zm9ybV0gfHwgIXRoaXMucGxhdGZvcm1Db25maWdbcGxhdGZvcm1dLm5hbWUpIHtcbiAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgcGxhdGZvcm0gJHtwbGF0Zm9ybX0gaGFzIGJlZW4gcmVnaXN0ZXJlZCFgKTtcbiAgICAgICAgfVxuXG4gICAgICAgIGNvbnN0IHBrZ05hbWUgPSByZWdpc3RlckluZm8ucGtnTmFtZSB8fCBwbGF0Zm9ybTtcbiAgICAgICAgdGhpcy5wa2dQcmlvcml0aWVzW3BrZ05hbWVdID0gY29uZmlnLnByaW9yaXR5IHx8IChwYXRoLmluY2x1ZGVzKEdsb2JhbFBhdGhzLndvcmtzcGFjZSkgPyAxIDogMCk7XG4gICAgICAgIHRoaXMuX3JlZ2lzdGVySTE4bihyZWdpc3RlckluZm8pO1xuICAgICAgICAvLyDms6jlhozmoKHpqozmlrnms5VcbiAgICAgICAgaWYgKHR5cGVvZiBjb25maWcudmVyaWZ5UnVsZU1hcCA9PT0gJ29iamVjdCcpIHtcbiAgICAgICAgICAgIGZvciAoY29uc3QgW3J1bGVOYW1lLCBpdGVtXSBvZiBPYmplY3QuZW50cmllcyhjb25maWcudmVyaWZ5UnVsZU1hcCkpIHtcbiAgICAgICAgICAgICAgICAvLyDmt7vliqDku6Ug5bmz5Y+wICsg5o+S5Lu2IOS9nOS4uiBrZXkg55qE5qCh6aqM6KeE5YiZXG4gICAgICAgICAgICAgICAgdmFsaWRhdG9yTWFuYWdlci5hZGRSdWxlKHJ1bGVOYW1lLCBpdGVtLCBwbGF0Zm9ybSArIHBrZ05hbWUpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgaWYgKGNvbmZpZy5kb2MgJiYgIWNvbmZpZy5kb2Muc3RhcnRzV2l0aCgnaHR0cCcpKSB7XG4gICAgICAgICAgICBjb25maWcuZG9jID0gVXRpbHMuVXJsLmdldERvY1VybChjb25maWcuZG9jKTtcbiAgICAgICAgfVxuICAgICAgICBpZiAodHlwZW9mIGNvbmZpZy5vcHRpb25zID09PSAnb2JqZWN0Jykge1xuICAgICAgICAgICAgbG9kYXNoLnNldCh0aGlzLnBrZ09wdGlvbkNvbmZpZ3MsIGAke3JlZ2lzdGVySW5mby5wbGF0Zm9ybX0uJHtwa2dOYW1lfWAsIGNvbmZpZy5vcHRpb25zKTtcbiAgICAgICAgICAgIE9iamVjdC5rZXlzKGNvbmZpZy5vcHRpb25zKS5mb3JFYWNoKChrZXkpID0+IHtcbiAgICAgICAgICAgICAgICBjaGVja0NvbmZpZ0RlZmF1bHQoY29uZmlnLm9wdGlvbnMhW2tleV0pO1xuICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICBhd2FpdCBidWlsZGVyQ29uZmlnLnNldFByb2plY3QoYHBsYXRmb3Jtcy4ke3BsYXRmb3JtfS5wYWNrYWdlcy4ke3BsYXRmb3JtfWAsIGdldE9wdGlvbnNEZWZhdWx0KGNvbmZpZy5vcHRpb25zKSwgJ2RlZmF1bHQnKTtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIOaVtOeQhumAmueUqOaehOW7uumAiemhueeahOagoemqjOinhOWImVxuICAgICAgICBpZiAoY29uZmlnLmNvbW1vbk9wdGlvbnMpIHtcbiAgICAgICAgICAgIC8vIOatpOacuuWItuS+nei1luS6huaPkuS7tueahOWQr+WKqOmhuuW6j+adpeWGmeWFpemFjee9rlxuICAgICAgICAgICAgaWYgKCF0aGlzLmNvbW1vbk9wdGlvbkNvbmZpZ1twbGF0Zm9ybV0pIHtcbiAgICAgICAgICAgICAgICAvLyDkvb/nlKjpu5jorqTpgJrnlKjphY3nva7lkozpppbkuKrmj5Lku7boh6rlrprkuYnnmoTpgJrnlKjphY3nva7ov5vooYzono3lkIhcbiAgICAgICAgICAgICAgICB0aGlzLmNvbW1vbk9wdGlvbkNvbmZpZ1twbGF0Zm9ybV0gPSBPYmplY3QuYXNzaWduKHt9LCBsb2Rhc2guZGVmYXVsdHNEZWVwKHt9LCBjb25maWcuY29tbW9uT3B0aW9ucywgSlNPTi5wYXJzZShKU09OLnN0cmluZ2lmeShjb21tb25PcHRpb25Db25maWdzKSkpKTtcbiAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgdGhpcy5jb21tb25PcHRpb25Db25maWdbcGxhdGZvcm1dID0gZGVmYXVsdE1lcmdlKHt9LCB0aGlzLmNvbW1vbk9wdGlvbkNvbmZpZ1twbGF0Zm9ybV0sIGNvbmZpZy5jb21tb25PcHRpb25zIHx8IHt9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGNvbnN0IGNvbW1vbk9wdGlvbnMgPSBjb25maWcuY29tbW9uT3B0aW9ucztcbiAgICAgICAgICAgIGZvciAoY29uc3Qga2V5IGluIGNvbW1vbk9wdGlvbnMpIHtcbiAgICAgICAgICAgICAgICBpZiAoY29tbW9uT3B0aW9uc1trZXldLnZlcmlmeVJ1bGVzKSB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMuY29tbW9uT3B0aW9uQ29uZmlnW3BsYXRmb3JtXVtrZXldID0gT2JqZWN0LmFzc2lnbih7fSwgdGhpcy5jb21tb25PcHRpb25Db25maWdbcGxhdGZvcm1dW2tleV0sIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIHZlcmlmeUtleTogcGxhdGZvcm0gKyBwa2dOYW1lLFxuICAgICAgICAgICAgICAgICAgICB9KTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICAgaWYgKGNvbmZpZy5jdXN0b21CdWlsZFN0YWdlcykge1xuICAgICAgICAgICAgLy8g5rOo5YaM5p6E5bu66Zi25q615oCn5Lu75YqhXG4gICAgICAgICAgICBsb2Rhc2guc2V0KHRoaXMuY3VzdG9tQnVpbGRTdGFnZXMsIGAke3BsYXRmb3JtfS4ke3BrZ05hbWV9YCwgY29uZmlnLmN1c3RvbUJ1aWxkU3RhZ2VzKTtcbiAgICAgICAgICAgIGxvZGFzaC5zZXQodGhpcy5jdXN0b21CdWlsZFN0YWdlc01hcCwgYCR7cGtnTmFtZX0uJHtwbGF0Zm9ybX1gLCBjb25maWcuY3VzdG9tQnVpbGRTdGFnZXMpO1xuICAgICAgICAgICAgYXdhaXQgYnVpbGRlckNvbmZpZy5zZXRQcm9qZWN0KGBwbGF0Zm9ybXMuJHtwbGF0Zm9ybX0uZ2VuZXJhdGVDb21waWxlQ29uZmlnYCwgdGhpcy5zaG91bGRHZW5lcmF0ZU9wdGlvbnMocGxhdGZvcm0pLCAnZGVmYXVsdCcpO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5wa2dQcmlvcml0aWVzW3BrZ05hbWVdID0gY29uZmlnLnByaW9yaXR5IHx8IDA7XG4gICAgICAgIHRoaXMuY29uZmlnTWFwW3BsYXRmb3JtXVtwa2dOYW1lXSA9IGNvbmZpZztcbiAgICAgICAgLy8g5rOo5YaMIGhvb2tzIOi3r+W+hFxuICAgICAgICBpZiAocmVnaXN0ZXJJbmZvLmhvb2tzKSB7XG4gICAgICAgICAgICBjb25maWcuaG9va3MgPSByZWdpc3RlckluZm8uaG9va3M7XG4gICAgICAgICAgICBsb2Rhc2guc2V0KHRoaXMuYnVpbGRlclBhdGhzTWFwLCBgJHtwa2dOYW1lfS4ke3BsYXRmb3JtfWAsIGNvbmZpZy5ob29rcyk7XG4gICAgICAgIH1cbiAgICAgICAgLy8g5rOo5YaM5p6E5bu65qih5p2/6I+c5Y2V6aG5XG4gICAgICAgIGNvbnNvbGUuZGVidWcoYFtCdWlsZF0gaW50ZXJuYWxSZWdpc3RlciBwa2coJHtwa2dOYW1lfSkgaW4gJHtwbGF0Zm9ybX0gcGxhdGZvcm0gc3VjY2VzcyFgKTtcbiAgICB9XG5cbiAgICBfcmVnaXN0ZXJJMThuKHJlZ2lzdGVySW5mbzogSUJ1aWxkZXJSZWdpc3RlckluZm8pIHtcbiAgICAgICAgY29uc3QgeyBwbGF0Zm9ybSwgcGF0aCB9ID0gcmVnaXN0ZXJJbmZvO1xuICAgICAgICBjb25zdCBpMThuUGF0aCA9IGpvaW4ocGF0aCwgJ2kxOG4nKTtcbiAgICAgICAgaWYgKGV4aXN0c1N5bmMoaTE4blBhdGgpKSB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIHJlYWRkaXJTeW5jKGkxOG5QYXRoKS5mb3JFYWNoKChmaWxlKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgIGlmIChmaWxlLmVuZHNXaXRoKCcuanNvbicpKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBsYW5nID0gYmFzZW5hbWUoZmlsZSwgJy5qc29uJyk7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBwYXRoID0gcmVnaXN0ZXJJbmZvLnBrZ05hbWUgfHwgcGxhdGZvcm07XG4gICAgICAgICAgICAgICAgICAgICAgICBpMThuLnJlZ2lzdGVyTGFuZ3VhZ2VQYXRjaChsYW5nLCBwYXRoLCByZWFkSlNPTlN5bmMoam9pbihpMThuUGF0aCwgZmlsZSkpKTtcbiAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICBpZiAocmVnaXN0ZXJJbmZvLnR5cGUgPT09ICdyZWdpc3RlcicpIHtcbiAgICAgICAgICAgICAgICAgICAgdGhyb3cgZXJyb3I7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoZXJyb3IpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHVibGljIGdldENvbW1vbk9wdGlvbkNvbmZpZ3MocGxhdGZvcm06IFBsYXRmb3JtKTogUmVjb3JkPHN0cmluZywgSUJ1aWxkZXJDb25maWdJdGVtPiB7XG4gICAgICAgIHJldHVybiB0aGlzLmNvbW1vbk9wdGlvbkNvbmZpZ1twbGF0Zm9ybV07XG4gICAgfVxuXG4gICAgcHVibGljIGdldENvbW1vbk9wdGlvbkNvbmZpZ0J5S2V5KGtleToga2V5b2YgSUJ1aWxkVGFza09wdGlvbiwgb3B0aW9uczogSUJ1aWxkVGFza09wdGlvbik6IElCdWlsZGVyQ29uZmlnSXRlbSB8IG51bGwge1xuICAgICAgICBjb25zdCBjb25maWcgPSB0aGlzLmNvbW1vbk9wdGlvbkNvbmZpZ1tvcHRpb25zLnBsYXRmb3JtIGFzIFBsYXRmb3JtXSAmJiB0aGlzLmNvbW1vbk9wdGlvbkNvbmZpZ1tvcHRpb25zLnBsYXRmb3JtIGFzIFBsYXRmb3JtXVtrZXldIHx8IHt9O1xuICAgICAgICBpZiAoY29tbW9uT3B0aW9uQ29uZmlnc1trZXldKSB7XG4gICAgICAgICAgICBjb25zdCBkZWZhdWx0Q29uZmlnID0gSlNPTi5wYXJzZShKU09OLnN0cmluZ2lmeShjb21tb25PcHRpb25Db25maWdzW2tleV0pKTtcbiAgICAgICAgICAgIGxvZGFzaC5kZWZhdWx0c0RlZXAoY29uZmlnLCBkZWZhdWx0Q29uZmlnKTtcbiAgICAgICAgfVxuICAgICAgICBpZiAoIWNvbmZpZyB8fCAhY29uZmlnLnZlcmlmeVJ1bGVzKSB7XG4gICAgICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gY29uZmlnO1xuICAgIH1cblxuICAgIHB1YmxpYyBnZXRQYWNrYWdlT3B0aW9uQ29uZmlnQnlLZXkoa2V5OiBzdHJpbmcsIHBrZ05hbWU6IHN0cmluZywgb3B0aW9uczogSUJ1aWxkVGFza09wdGlvbik6IElCdWlsZGVyQ29uZmlnSXRlbSB8IG51bGwge1xuICAgICAgICBpZiAoIWtleSB8fCAhcGtnTmFtZSkge1xuICAgICAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICAgIH1cbiAgICAgICAgY29uc3QgY29uZmlncyA9IHRoaXMucGtnT3B0aW9uQ29uZmlnc1tvcHRpb25zLnBsYXRmb3JtIGFzIFBsYXRmb3JtXVtwa2dOYW1lXTtcbiAgICAgICAgaWYgKCFjb25maWdzKSB7XG4gICAgICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gbG9kYXNoLmdldChjb25maWdzLCBrZXkpO1xuICAgIH1cblxuICAgIHB1YmxpYyBnZXRPcHRpb25Db25maWdCeUtleShrZXk6IGtleW9mIElCdWlsZFRhc2tPcHRpb24sIG9wdGlvbnM6IElCdWlsZFRhc2tPcHRpb24pOiBJQnVpbGRlckNvbmZpZ0l0ZW0gfCBudWxsIHtcbiAgICAgICAgaWYgKCFrZXkpIHtcbiAgICAgICAgICAgIHJldHVybiBudWxsO1xuICAgICAgICB9XG4gICAgICAgIGNvbnN0IGtleU1hdGNoID0ga2V5ICYmIChrZXkpLm1hdGNoKC9eb3B0aW9ucy5wYWNrYWdlcy4oKFteLl0qKS4qKSQvKTtcbiAgICAgICAgaWYgKCFrZXlNYXRjaCB8fCAha2V5TWF0Y2hbMl0pIHtcbiAgICAgICAgICAgIHJldHVybiB0aGlzLmdldENvbW1vbk9wdGlvbkNvbmZpZ0J5S2V5KGtleSwgb3B0aW9ucyk7XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBbLCBwYXRoLCBwa2dOYW1lXSA9IGtleU1hdGNoO1xuICAgICAgICByZXR1cm4gdGhpcy5nZXRQYWNrYWdlT3B0aW9uQ29uZmlnQnlLZXkocGF0aCwgcGtnTmFtZSwgb3B0aW9ucyk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5a6M5pW05qCh6aqM5p6E5bu65Y+C5pWw77yI5qCh6aqM5bmz5Y+w5o+S5Lu255u45YWz55qE5Y+C5pWw5qCh6aqM77yJXG4gICAgICogQHBhcmFtIG9wdGlvbnNcbiAgICAgKi9cbiAgICBwdWJsaWMgYXN5bmMgY2hlY2tPcHRpb25zKG9wdGlvbnM6IE1ha2VSZXF1aXJlZDxJQnVpbGRDb21tYW5kT3B0aW9uLCAncGxhdGZvcm0nIHwgJ21haW5CdW5kbGVDb21wcmVzc2lvblR5cGUnPik6IFByb21pc2U8dW5kZWZpbmVkIHwgSUJ1aWxkVGFza09wdGlvbj4ge1xuICAgICAgICAvLyDlr7nlj4LmlbDlgZrmlbDmja7pqozor4FcbiAgICAgICAgbGV0IGNoZWNrUmVzID0gdHJ1ZTtcbiAgICAgICAgaWYgKHRoaXMuYnVuZGxlQ29uZmlnc1tvcHRpb25zLnBsYXRmb3JtIGFzIFBsYXRmb3JtXSkge1xuICAgICAgICAgICAgY29uc3Qgc3VwcG9ydGVkQ29tcHJlc3Npb25UeXBlcyA9IHRoaXMuYnVuZGxlQ29uZmlnc1tvcHRpb25zLnBsYXRmb3JtIGFzIFBsYXRmb3JtXS5zdXBwb3J0T3B0aW9ucy5jb21wcmVzc2lvblR5cGU7XG4gICAgICAgICAgICBjb25zdCBjb21wcmVzc2lvblR5cGVSZXN1bHQgPSBhd2FpdCBjaGVja0J1bmRsZUNvbXByZXNzaW9uU2V0dGluZyhvcHRpb25zLm1haW5CdW5kbGVDb21wcmVzc2lvblR5cGUsIHN1cHBvcnRlZENvbXByZXNzaW9uVHlwZXMpO1xuICAgICAgICAgICAgY29uc3QgaXNWYWxpZCA9IHZhbGlkYXRvci5jaGVja1dpdGhJbnRlcm5hbFJ1bGUoJ3ZhbGlkJywgY29tcHJlc3Npb25UeXBlUmVzdWx0Lm5ld1ZhbHVlKTtcbiAgICAgICAgICAgIGlmIChpc1ZhbGlkKSB7XG4gICAgICAgICAgICAgICAgbG9kYXNoLnNldChvcHRpb25zLCAnbWFpbkJ1bmRsZUNvbXByZXNzaW9uVHlwZScsIGNvbXByZXNzaW9uVHlwZVJlc3VsdC5uZXdWYWx1ZSk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICAvLyDmnInmiqXplJnkv6Hmga/vvIzkuZ/mnInkv67lpI3lgLzvvIzlj6rlj5HmiqXplJnkuI3kuK3mlq3vvIzkvb/nlKjmlrDlgLxcbiAgICAgICAgICAgIGlmIChjb21wcmVzc2lvblR5cGVSZXN1bHQuZXJyb3IgJiYgaXNWYWxpZCkge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUud2FybihpMThuLnQoJ2J1aWxkZXIud2Fybi5jaGVja19mYWlsZWRfd2l0aF9uZXdfdmFsdWUnLCB7XG4gICAgICAgICAgICAgICAgICAgIGtleTogJ21haW5CdW5kbGVDb21wcmVzc2lvblR5cGUnLFxuICAgICAgICAgICAgICAgICAgICB2YWx1ZTogb3B0aW9ucy5tYWluQnVuZGxlQ29tcHJlc3Npb25UeXBlLFxuICAgICAgICAgICAgICAgICAgICBlcnJvcjogaTE4bi50cmFuc0kxOG5OYW1lKGNvbXByZXNzaW9uVHlwZVJlc3VsdC5lcnJvcikgfHwgY29tcHJlc3Npb25UeXBlUmVzdWx0LmVycm9yLFxuICAgICAgICAgICAgICAgICAgICBuZXdWYWx1ZTogSlNPTi5zdHJpbmdpZnkoY29tcHJlc3Npb25UeXBlUmVzdWx0Lm5ld1ZhbHVlKSxcbiAgICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICBjb25zb2xlLmRlYnVnKGBDYW4gbm90IGZpbmQgYnVuZGxlIGNvbmZpZyB3aXRoIHBsYXRmb3JtICR7b3B0aW9ucy5wbGF0Zm9ybX1gKTtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vICjmoKHpqozlpITlt7Lnu4/lgZrkuobplJnor6/mlbDmja7kvb/nlKjpu5jorqTlgLznmoTlpITnkIYp5qOA6aqM5pWw5o2u6YCa6L+H5ZCO5YGa5LiA5qyh5pWw5o2u6J6N5ZCIXG4gICAgICAgIGNvbnN0IGRlZmF1bHRPcHRpb25zID0gYXdhaXQgdGhpcy5nZXRPcHRpb25zQnlQbGF0Zm9ybShvcHRpb25zLnBsYXRmb3JtKTtcbiAgICAgICAgLy8gbG9kYXNoIOeahCBkZWZhdWx0c0RlZXAg5Lya5a+55pWw57uE5Lmf6L+b6KGM5rex5bqm5ZCI5bm277yM5LiN56ym5ZCI5oiR5Lus55qE5L2/55So6aKE5pyf77yM6ZyA6KaB6Ieq5bex57yW5YaZ6K+l5Ye95pWwXG4gICAgICAgIGNvbnN0IHJpZ2h0T3B0aW9ucyA9IGRlZmF1bHRzRGVlcChKU09OLnBhcnNlKEpTT04uc3RyaW5naWZ5KG9wdGlvbnMpKSwgZGVmYXVsdE9wdGlvbnMpO1xuICAgICAgICAvLyDkvKDpgJLkuoYgYnVpbGRTdGFnZUdyb3VwIOeahOmAiemhue+8jOS4jemcgOimgeWBmum7mOiupOWAvOWQiOW5tlxuICAgICAgICBpZiAoJ2J1aWxkU3RhZ2VHcm91cCcgaW4gb3B0aW9ucykge1xuICAgICAgICAgICAgcmlnaHRPcHRpb25zLmJ1aWxkU3RhZ2VHcm91cCA9IG9wdGlvbnMuYnVpbGRTdGFnZUdyb3VwO1xuICAgICAgICB9XG4gICAgICAgIC8vIOmAmueUqOWPguaVsOeahOaehOW7uuagoemqjCwg6ZyA6KaB5L2/55So6buY6K6k5YC86KGl5YWo5omA5pyJ55qEIGtleVxuICAgICAgICBmb3IgKGNvbnN0IGtleSBvZiBPYmplY3Qua2V5cyhyaWdodE9wdGlvbnMpKSB7XG4gICAgICAgICAgICBpZiAoa2V5ID09PSAncGFja2FnZXMnKSB7XG4gICAgICAgICAgICAgICAgY29udGludWU7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBjb25zdCByZXMgPSBhd2FpdCB0aGlzLmNoZWNrQ29tbW9uT3B0aW9uQnlLZXkoa2V5IGFzIGtleW9mIElCdWlsZFRhc2tPcHRpb24sIHJpZ2h0T3B0aW9uc1trZXldLCByaWdodE9wdGlvbnMpO1xuICAgICAgICAgICAgaWYgKHJlcyAmJiByZXMuZXJyb3IgJiYgcmVzLmxldmVsID09PSAnZXJyb3InKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgZXJyTXNnID0gaTE4bi50cmFuc0kxOG5OYW1lKHJlcy5lcnJvcikgfHwgcmVzLmVycm9yO1xuICAgICAgICAgICAgICAgIGlmICghdmFsaWRhdG9yLmNoZWNrV2l0aEludGVybmFsUnVsZSgndmFsaWQnLCByZXMubmV3VmFsdWUpKSB7XG4gICAgICAgICAgICAgICAgICAgIGNoZWNrUmVzID0gZmFsc2U7XG4gICAgICAgICAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoaTE4bi50KCdidWlsZGVyLmVycm9yLmNoZWNrX2ZhaWxlZCcsIHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGtleSxcbiAgICAgICAgICAgICAgICAgICAgICAgIHZhbHVlOiBKU09OLnN0cmluZ2lmeShyaWdodE9wdGlvbnNba2V5XSksXG4gICAgICAgICAgICAgICAgICAgICAgICBlcnJvcjogZXJyTXNnLFxuICAgICAgICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICAgICAgICAgIC8vIOWHuueOsOajgOafpemUmeivr++8jOebtOaOpeS4reaWreaehOW7ulxuICAgICAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICAgICAgLy8g5bi46KeE5p6E5bu65aaC5p6c5paw55qE5YC85Y+v55So77yM5LiN5Lit5pat77yM5Y+q6K2m5ZGKXG4gICAgICAgICAgICAgICAgICAgIGNvbnNvbGUud2FybihpMThuLnQoJ2J1aWxkZXIud2Fybi5jaGVja19mYWlsZWRfd2l0aF9uZXdfdmFsdWUnLCB7XG4gICAgICAgICAgICAgICAgICAgICAgICBrZXksXG4gICAgICAgICAgICAgICAgICAgICAgICB2YWx1ZTogSlNPTi5zdHJpbmdpZnkocmlnaHRPcHRpb25zW2tleV0pLFxuICAgICAgICAgICAgICAgICAgICAgICAgZXJyb3I6IGVyck1zZyxcbiAgICAgICAgICAgICAgICAgICAgICAgIG5ld1ZhbHVlOiBKU09OLnN0cmluZ2lmeShyZXMubmV3VmFsdWUpLFxuICAgICAgICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmlnaHRPcHRpb25zW2tleV0gPSByZXMubmV3VmFsdWU7XG4gICAgICAgIH1cbiAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgdGhpcy5jaGVja1BsdWdpbk9wdGlvbnMocmlnaHRPcHRpb25zKTtcbiAgICAgICAgaWYgKCFyZXN1bHQpIHtcbiAgICAgICAgICAgIGNoZWNrUmVzID0gZmFsc2U7XG4gICAgICAgIH1cbiAgICAgICAgaWYgKGNoZWNrUmVzKSB7XG4gICAgICAgICAgICByZXR1cm4gcmlnaHRPcHRpb25zO1xuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHVibGljIGFzeW5jIGNoZWNrQ29tbW9uT3B0aW9ucyhvcHRpb25zOiBJQnVpbGRUYXNrT3B0aW9uKSB7XG4gICAgICAgIGNvbnN0IGNoZWNrUmVzOiBSZWNvcmQ8c3RyaW5nLCBCdWlsZENoZWNrUmVzdWx0PiA9IHt9O1xuICAgICAgICBmb3IgKGNvbnN0IGtleSBvZiBPYmplY3Qua2V5cyhvcHRpb25zKSkge1xuICAgICAgICAgICAgaWYgKGtleSA9PT0gJ3BhY2thZ2VzJykge1xuICAgICAgICAgICAgICAgIGNvbnRpbnVlO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgLy8gQHRzLWlnbm9yZVxuICAgICAgICAgICAgY2hlY2tSZXNba2V5XSA9IGF3YWl0IHRoaXMuY2hlY2tDb21tb25PcHRpb25CeUtleShrZXkgYXMga2V5b2YgSUJ1aWxkVGFza09wdGlvbiwgb3B0aW9uc1trZXldLCBvcHRpb25zKTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gY2hlY2tSZXM7XG4gICAgfVxuXG4gICAgcHVibGljIGFzeW5jIGNoZWNrQ29tbW9uT3B0aW9uQnlLZXkoa2V5OiBrZXlvZiBJQnVpbGRUYXNrT3B0aW9uLCB2YWx1ZTogYW55LCBvcHRpb25zOiBJQnVpbGRUYXNrT3B0aW9uKTogUHJvbWlzZTxCdWlsZENoZWNrUmVzdWx0PiB7XG4gICAgICAgIC8vIOS8mOWFiOS9v+eUqOiHquWumuS5ieeahOagoemqjOWHveaVsFxuICAgICAgICBjb25zdCByZXMgPSBhd2FpdCBjaGVja0J1aWxkQ29tbW9uT3B0aW9uc0J5S2V5KGtleSwgdmFsdWUsIG9wdGlvbnMpO1xuICAgICAgICBpZiAocmVzKSB7XG4gICAgICAgICAgICByZXR1cm4gcmVzO1xuICAgICAgICB9XG4gICAgICAgIGNvbnN0IGNvbmZpZyA9IHRoaXMuZ2V0Q29tbW9uT3B0aW9uQ29uZmlnQnlLZXkoa2V5LCBvcHRpb25zKTtcbiAgICAgICAgaWYgKCFjb25maWcpIHtcbiAgICAgICAgICAgIHJldHVybiB7XG4gICAgICAgICAgICAgICAgbmV3VmFsdWU6IHZhbHVlLFxuICAgICAgICAgICAgICAgIGVycm9yOiAnJyxcbiAgICAgICAgICAgICAgICBsZXZlbDogJ2Vycm9yJyxcbiAgICAgICAgICAgIH07XG4gICAgICAgIH1cblxuICAgICAgICBjb25zdCBlcnJvciA9IGF3YWl0IHZhbGlkYXRvck1hbmFnZXIuY2hlY2soXG4gICAgICAgICAgICB2YWx1ZSxcbiAgICAgICAgICAgIGNvbmZpZy52ZXJpZnlSdWxlcyEsXG4gICAgICAgICAgICBvcHRpb25zLFxuICAgICAgICAgICAgdGhpcy5jb21tb25PcHRpb25Db25maWdbb3B0aW9ucy5wbGF0Zm9ybSBhcyBQbGF0Zm9ybV0gJiYgdGhpcy5jb21tb25PcHRpb25Db25maWdbb3B0aW9ucy5wbGF0Zm9ybSBhcyBQbGF0Zm9ybV1ba2V5XT8udmVyaWZ5S2V5IHx8IChvcHRpb25zLnBsYXRmb3JtICsgb3B0aW9ucy5wbGF0Zm9ybSksXG4gICAgICAgICk7XG4gICAgICAgIHJldHVybiB7XG4gICAgICAgICAgICBlcnJvcixcbiAgICAgICAgICAgIG5ld1ZhbHVlOiBlcnJvciA/IGNvbmZpZy5kZWZhdWx0IDogdmFsdWUsXG4gICAgICAgICAgICBsZXZlbDogY29uZmlnLnZlcmlmeUxldmVsIHx8ICdlcnJvcicsXG4gICAgICAgIH07XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5qCh6aqM5p6E5bu65o+S5Lu25rOo5YaM55qE5p6E5bu65Y+C5pWwXG4gICAgICogQHBhcmFtIG9wdGlvbnNcbiAgICAgKi9cbiAgICBwcml2YXRlIGFzeW5jIGNoZWNrUGx1Z2luT3B0aW9ucyhvcHRpb25zOiBJQnVpbGRUYXNrT3B0aW9uKSB7XG4gICAgICAgIGlmICh0eXBlb2Ygb3B0aW9ucy5wYWNrYWdlcyAhPT0gJ29iamVjdCcpIHtcbiAgICAgICAgICAgIHJldHVybiBmYWxzZTtcbiAgICAgICAgfVxuICAgICAgICBsZXQgY2hlY2tSZXMgPSB0cnVlO1xuICAgICAgICBmb3IgKGNvbnN0IHBrZ05hbWUgb2YgT2JqZWN0LmtleXMob3B0aW9ucy5wYWNrYWdlcykpIHtcbiAgICAgICAgICAgIGNvbnN0IHBhY2thZ2VPcHRpb25zID0gb3B0aW9ucy5wYWNrYWdlc1twa2dOYW1lIGFzIFBsYXRmb3JtXTtcbiAgICAgICAgICAgIGlmICghcGFja2FnZU9wdGlvbnMpIHtcbiAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgY29uc3QgYnVpbGRDb25maWcgPSBwbHVnaW5NYW5hZ2VyLmNvbmZpZ01hcFtvcHRpb25zLnBsYXRmb3JtIGFzIFBsYXRmb3JtXVtwa2dOYW1lXTtcbiAgICAgICAgICAgIGlmICghYnVpbGRDb25maWcgfHwgIWJ1aWxkQ29uZmlnLm9wdGlvbnMpIHtcbiAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGZvciAoY29uc3Qga2V5IG9mIE9iamVjdC5rZXlzKHBhY2thZ2VPcHRpb25zKSkge1xuICAgICAgICAgICAgICAgIGlmICghYnVpbGRDb25maWcub3B0aW9uc1trZXldIHx8ICFidWlsZENvbmZpZy5vcHRpb25zW2tleV0udmVyaWZ5UnVsZXMpIHtcbiAgICAgICAgICAgICAgICAgICAgY29udGludWU7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIC8vIEB0cy1pZ25vcmVcbiAgICAgICAgICAgICAgICBjb25zdCB2YWx1ZTogYW55ID0gcGFja2FnZU9wdGlvbnNba2V5XTtcbiAgICAgICAgICAgICAgICBjb25zdCBlcnJvciA9IGF3YWl0IHZhbGlkYXRvck1hbmFnZXIuY2hlY2soXG4gICAgICAgICAgICAgICAgICAgIHZhbHVlLFxuICAgICAgICAgICAgICAgICAgICBidWlsZENvbmZpZy5vcHRpb25zW2tleV0udmVyaWZ5UnVsZXMhLFxuICAgICAgICAgICAgICAgICAgICBvcHRpb25zLFxuICAgICAgICAgICAgICAgICAgICBwbHVnaW5NYW5hZ2VyLmNvbW1vbk9wdGlvbkNvbmZpZ1tvcHRpb25zLnBsYXRmb3JtIGFzIFBsYXRmb3JtXVtrZXldPy52ZXJpZnlLZXkgfHwgKG9wdGlvbnMucGxhdGZvcm0gKyBwa2dOYW1lKSxcbiAgICAgICAgICAgICAgICApO1xuICAgICAgICAgICAgICAgIGlmICghZXJyb3IpIHtcbiAgICAgICAgICAgICAgICAgICAgY29udGludWU7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIGxldCB1c2VEZWZhdWx0ID0gdmFsaWRhdG9yLmNoZWNrV2l0aEludGVybmFsUnVsZSgndmFsaWQnLCBidWlsZENvbmZpZy5vcHRpb25zW2tleV0uZGVmYXVsdCk7XG4gICAgICAgICAgICAgICAgLy8g5pyJ6buY6K6k5YC85Lmf6ZyA6KaB5YaN6LWw5LiA6YGN5qCh6aqMXG4gICAgICAgICAgICAgICAgaWYgKHVzZURlZmF1bHQpIHtcbiAgICAgICAgICAgICAgICAgICAgdXNlRGVmYXVsdCA9ICEoYXdhaXQgdmFsaWRhdG9yTWFuYWdlci5jaGVjayhcbiAgICAgICAgICAgICAgICAgICAgICAgIGJ1aWxkQ29uZmlnLm9wdGlvbnNba2V5XS5kZWZhdWx0LFxuICAgICAgICAgICAgICAgICAgICAgICAgYnVpbGRDb25maWcub3B0aW9uc1trZXldLnZlcmlmeVJ1bGVzISxcbiAgICAgICAgICAgICAgICAgICAgICAgIG9wdGlvbnMsXG4gICAgICAgICAgICAgICAgICAgICAgICBwbHVnaW5NYW5hZ2VyLmNvbW1vbk9wdGlvbkNvbmZpZ1tvcHRpb25zLnBsYXRmb3JtIGFzIFBsYXRmb3JtXVtrZXldPy52ZXJpZnlLZXkgfHwgKG9wdGlvbnMucGxhdGZvcm0gKyBwa2dOYW1lKSxcbiAgICAgICAgICAgICAgICAgICAgKSk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIGNvbnN0IHZlcmlmeUxldmVsOiBJQ29uc29sZVR5cGUgPSBidWlsZENvbmZpZy5vcHRpb25zW2tleV0udmVyaWZ5TGV2ZWwgfHwgJ2Vycm9yJztcbiAgICAgICAgICAgICAgICBjb25zdCBlcnJNc2cgPSAodHlwZW9mIGVycm9yID09PSAnc3RyaW5nJyAmJiBpMThuLnRyYW5zSTE4bk5hbWUoZXJyb3IpKSB8fCBlcnJvcjtcblxuICAgICAgICAgICAgICAgIGlmICghdXNlRGVmYXVsdCAmJiB2ZXJpZnlMZXZlbCA9PT0gJ2Vycm9yJykge1xuICAgICAgICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKGkxOG4udCgnYnVpbGRlci5lcnJvci5jaGVja19mYWlsZWQnLCB7XG4gICAgICAgICAgICAgICAgICAgICAgICBrZXk6IGBvcHRpb25zLnBhY2thZ2VzLiR7cGtnTmFtZX0uJHtrZXl9YCxcbiAgICAgICAgICAgICAgICAgICAgICAgIHZhbHVlOiBKU09OLnN0cmluZ2lmeSh2YWx1ZSksXG4gICAgICAgICAgICAgICAgICAgICAgICBlcnJvcjogZXJyTXNnLFxuICAgICAgICAgICAgICAgICAgICB9KSk7XG4gICAgICAgICAgICAgICAgICAgIGNoZWNrUmVzID0gZmFsc2U7XG4gICAgICAgICAgICAgICAgICAgIGNvbnRpbnVlO1xuICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IGNvbnNvbGVUeXBlID0gKHZlcmlmeUxldmVsICE9PSAnZXJyb3InICYmIG5ld0NvbnNvbGVbdmVyaWZ5TGV2ZWxdKSA/IHZlcmlmeUxldmVsIDogJ3dhcm4nO1xuICAgICAgICAgICAgICAgICAgICAvLyDmnInmiqXplJnkv6Hmga/vvIzkvYbmnInpu5jorqTlgLzvvIzmiqXplJnlkI7loavlhYXpu5jorqTlgLxcbiAgICAgICAgICAgICAgICAgICAgbmV3Q29uc29sZVtjb25zb2xlVHlwZV0oaTE4bi50KCdidWlsZGVyLndhcm4uY2hlY2tfZmFpbGVkX3dpdGhfbmV3X3ZhbHVlJywge1xuICAgICAgICAgICAgICAgICAgICAgICAga2V5OiBgb3B0aW9ucy5wYWNrYWdlcy4ke3BrZ05hbWV9LiR7a2V5fWAsXG4gICAgICAgICAgICAgICAgICAgICAgICB2YWx1ZTogSlNPTi5zdHJpbmdpZnkodmFsdWUpLFxuICAgICAgICAgICAgICAgICAgICAgICAgZXJyb3I6IGVyck1zZyxcbiAgICAgICAgICAgICAgICAgICAgICAgIG5ld1ZhbHVlOiBKU09OLnN0cmluZ2lmeShidWlsZENvbmZpZy5vcHRpb25zW2tleV0uZGVmYXVsdCksXG4gICAgICAgICAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICAgICAgICAgICAgbG9kYXNoLnNldChwYWNrYWdlT3B0aW9ucywga2V5LCBidWlsZENvbmZpZy5vcHRpb25zW2tleV0uZGVmYXVsdCk7XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgcmV0dXJuIGNoZWNrUmVzO1xuICAgIH1cblxuICAgIHB1YmxpYyBzaG91bGRHZW5lcmF0ZU9wdGlvbnMocGxhdGZvcm06IFBsYXRmb3JtIHwgc3RyaW5nKTogYm9vbGVhbiB7XG4gICAgICAgIGNvbnN0IGN1c3RvbUJ1aWxkU3RhZ2VNYXAgPSB0aGlzLmN1c3RvbUJ1aWxkU3RhZ2VzW3BsYXRmb3JtXTtcbiAgICAgICAgcmV0dXJuICEhT2JqZWN0LnZhbHVlcyhjdXN0b21CdWlsZFN0YWdlTWFwKS5maW5kKChzdGFnZXMpID0+IHN0YWdlcy5maW5kKChzdGFnZUl0ZW0gPT4gc3RhZ2VJdGVtLnJlcXVpcmVkQnVpbGRPcHRpb25zICE9PSBmYWxzZSkpKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDojrflj5blubPlj7Dpu5jorqTlgLxcbiAgICAgKiBAcGFyYW0gcGxhdGZvcm1cbiAgICAgKi9cbiAgICBwdWJsaWMgYXN5bmMgZ2V0T3B0aW9uc0J5UGxhdGZvcm08UCBleHRlbmRzIFBsYXRmb3JtIHwgc3RyaW5nPihwbGF0Zm9ybTogUCk6IFByb21pc2U8SUJ1aWxkVGFza09wdGlvbj4ge1xuICAgICAgICBjb25zdCBvcHRpb25zID0gYXdhaXQgYnVpbGRlckNvbmZpZy5nZXRQcm9qZWN0PElCdWlsZFRhc2tPcHRpb24+KGBwbGF0Zm9ybXMuJHtwbGF0Zm9ybX1gKTtcbiAgICAgICAgY29uc3QgY29tbW9uT3B0aW9ucyA9IGF3YWl0IGJ1aWxkZXJDb25maWcuZ2V0UHJvamVjdDxJQnVpbGRDb21tYW5kT3B0aW9uPihgY29tbW9uYCk7XG4gICAgICAgIGNvbW1vbk9wdGlvbnMucGxhdGZvcm0gPSBwbGF0Zm9ybTtcbiAgICAgICAgY29tbW9uT3B0aW9ucy5vdXRwdXROYW1lID0gcGxhdGZvcm07XG4gICAgICAgIHJldHVybiBPYmplY3QuYXNzaWduKGNvbW1vbk9wdGlvbnMsIG9wdGlvbnMpO1xuICAgIH1cblxuICAgIHB1YmxpYyBnZXRUZXh0dXJlUGxhdGZvcm1Db25maWdzKCk6IFJlY29yZDxzdHJpbmcsIElUZXh0dXJlQ29tcHJlc3NDb25maWc+IHtcbiAgICAgICAgY29uc3QgcmVzdWx0OiBSZWNvcmQ8c3RyaW5nLCBJVGV4dHVyZUNvbXByZXNzQ29uZmlnPiA9IHt9O1xuICAgICAgICBPYmplY3Qua2V5cyh0aGlzLnBsYXRmb3JtQ29uZmlnKS5mb3JFYWNoKChwbGF0Zm9ybSkgPT4ge1xuICAgICAgICAgICAgcmVzdWx0W3BsYXRmb3JtXSA9IHtcbiAgICAgICAgICAgICAgICBuYW1lOiB0aGlzLnBsYXRmb3JtQ29uZmlnW3BsYXRmb3JtXS5uYW1lLFxuICAgICAgICAgICAgICAgIHRleHR1cmVDb21wcmVzc0NvbmZpZzogdGhpcy5wbGF0Zm9ybUNvbmZpZ1twbGF0Zm9ybV0udGV4dHVyZSxcbiAgICAgICAgICAgIH07XG4gICAgICAgIH0pO1xuICAgICAgICByZXR1cm4gcmVzdWx0O1xuICAgIH1cblxuICAgIHB1YmxpYyBxdWVyeVBsYXRmb3JtQ29uZmlnKCkge1xuICAgICAgICByZXR1cm4ge1xuICAgICAgICAgICAgbmF0aXZlOiBPYmplY3Qua2V5cyh0aGlzLnBsYXRmb3JtQ29uZmlnKS5maWx0ZXIoKHBsYXRmb3JtKSA9PiBOQVRJVkVfUExBVEZPUk0uaW5jbHVkZXMocGxhdGZvcm0gYXMgUGxhdGZvcm0pKSxcbiAgICAgICAgICAgIGNvbmZpZzogdGhpcy5wbGF0Zm9ybUNvbmZpZyxcbiAgICAgICAgfTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDojrflj5bluKbmnInpkqnlrZDlh73mlbDnmoTmnoTlu7rpmLbmrrXku7vliqFcbiAgICAgKiBAcGFyYW0gcGxhdGZvcm0gXG4gICAgICogQHJldHVybnMgXG4gICAgICovXG4gICAgcHVibGljIGdldEJ1aWxkU3RhZ2VXaXRoSG9va1Rhc2tzKHBsYXRmb3JtOiBQbGF0Zm9ybSB8IHN0cmluZywgdGFza05hbWU6IHN0cmluZyk6IElCdWlsZFN0YWdlSXRlbSB8IG51bGwge1xuICAgICAgICBjb25zdCBjdXN0b21TdGFnZXMgPSB0aGlzLmN1c3RvbUJ1aWxkU3RhZ2VzW3BsYXRmb3JtXTtcbiAgICAgICAgaWYgKCFjdXN0b21TdGFnZXMpIHtcbiAgICAgICAgICAgIHJldHVybiBudWxsO1xuICAgICAgICB9XG4gICAgICAgIGNvbnN0IHBrZ05hbWVPcmRlciA9IHRoaXMuc29ydFBrZ05hbWVXaWR0aFByaW9yaXR5KE9iamVjdC5rZXlzKGN1c3RvbVN0YWdlcykpO1xuICAgICAgICBmb3IgKGNvbnN0IHBrZ05hbWUgb2YgcGtnTmFtZU9yZGVyKSB7XG4gICAgICAgICAgICBjb25zdCBzdGFnZSA9IGN1c3RvbVN0YWdlc1twa2dOYW1lXS5maW5kKChpdGVtOiBJQnVpbGRTdGFnZUl0ZW0pID0+IGl0ZW0uaG9vayA9PT0gdGFza05hbWUpO1xuICAgICAgICAgICAgaWYgKHN0YWdlKSB7XG4gICAgICAgICAgICAgICAgcmV0dXJuIHN0YWdlO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICAgIHJldHVybiBudWxsO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOagueaNruaPkuS7tuadg+mHjeS8oOWPgueahOaPkuS7tuaVsOe7hFxuICAgICAqIEBwYXJhbSBwa2dOYW1lcyBcbiAgICAgKiBAcmV0dXJucyBcbiAgICAgKi9cbiAgICBwcml2YXRlIHNvcnRQa2dOYW1lV2lkdGhQcmlvcml0eShwa2dOYW1lczogc3RyaW5nW10pIHtcbiAgICAgICAgcmV0dXJuIHBrZ05hbWVzLnNvcnQoKGEsIGIpID0+IHtcbiAgICAgICAgICAgIC8vIOW5s+WPsOaehOW7uuaPkuS7tueahOmhuuW6j+Wni+e7iOWcqOWklumDqOazqOWGjOeahOS7u+aEj+aPkuS7tuS5i+S4ilxuICAgICAgICAgICAgaWYgKCFQTEFURk9STVMuaW5jbHVkZXMoYSkgJiYgUExBVEZPUk1TLmluY2x1ZGVzKGIpKSB7XG4gICAgICAgICAgICAgICAgcmV0dXJuIDE7XG4gICAgICAgICAgICB9IGVsc2UgaWYgKFBMQVRGT1JNUy5pbmNsdWRlcyhhKSAmJiAhUExBVEZPUk1TLmluY2x1ZGVzKGIpKSB7XG4gICAgICAgICAgICAgICAgcmV0dXJuIC0xO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgcmV0dXJuIHRoaXMucGtnUHJpb3JpdGllc1tiXSAtIHRoaXMucGtnUHJpb3JpdGllc1thXTtcbiAgICAgICAgfSk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog6I635Y+W5bmz5Y+w5o+S5Lu255qE5p6E5bu66Lev5b6E5L+h5oGvXG4gICAgICogQHBhcmFtIHBsYXRmb3JtXG4gICAgICovXG4gICAgcHVibGljIGdldEhvb2tzSW5mbyhwbGF0Zm9ybTogUGxhdGZvcm0gfCBzdHJpbmcpOiBJQnVpbGRIb29rc0luZm8ge1xuICAgICAgICAvLyDkuLrkuobkv53pmpzmj5Lku7bnmoTlhYjlkI7ms6jlhozpobrluo/vvIzph4fnlKjkuobmlbDnu4TnmoTmlrnlvI/kvKDpgJJcbiAgICAgICAgY29uc3QgcmVzdWx0OiBJQnVpbGRIb29rc0luZm8gPSB7XG4gICAgICAgICAgICBwa2dOYW1lT3JkZXI6IFtdLFxuICAgICAgICAgICAgaW5mb3M6IHt9LFxuICAgICAgICB9O1xuICAgICAgICBPYmplY3Qua2V5cyh0aGlzLmJ1aWxkZXJQYXRoc01hcFtwbGF0Zm9ybV0pLmZvckVhY2goKHBrZ05hbWUpID0+IHtcbiAgICAgICAgICAgIHJlc3VsdC5pbmZvc1twa2dOYW1lXSA9IHtcbiAgICAgICAgICAgICAgICBwYXRoOiB0aGlzLmJ1aWxkZXJQYXRoc01hcFtwbGF0Zm9ybV1bcGtnTmFtZV0sXG4gICAgICAgICAgICAgICAgaW50ZXJuYWw6IHBrZ05hbWUgPT09IHBsYXRmb3JtLFxuICAgICAgICAgICAgfTtcbiAgICAgICAgfSk7XG4gICAgICAgIHJlc3VsdC5wa2dOYW1lT3JkZXIgPSB0aGlzLnNvcnRQa2dOYW1lV2lkdGhQcmlvcml0eShPYmplY3Qua2V5cyhyZXN1bHQuaW5mb3MpKTtcbiAgICAgICAgcmV0dXJuIHJlc3VsdDtcbiAgICB9XG5cbiAgICBwdWJsaWMgZ2V0QnVpbGRUZW1wbGF0ZUNvbmZpZyhwbGF0Zm9ybTogc3RyaW5nKSB7XG4gICAgICAgIHJldHVybiB0aGlzLmJ1aWxkVGVtcGxhdGVDb25maWdNYXBbdGhpcy5wbGF0Zm9ybUNvbmZpZ1twbGF0Zm9ybV0uY3JlYXRlVGVtcGxhdGVMYWJlbF07XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5qC55o2u57G75Z6L6I635Y+W5a+55bqU55qE5omn6KGM5pa55rOVXG4gICAgICogQHBhcmFtIHR5cGUgXG4gICAgICogQHJldHVybnMgXG4gICAgICovXG4gICAgcHVibGljIGdldEFzc2V0SGFuZGxlcnModHlwZTogSUN1c3RvbUFzc2V0SGFuZGxlclR5cGUpIHtcbiAgICAgICAgY29uc3QgcGtnTmFtZXMgPSBPYmplY3Qua2V5cyh0aGlzLmFzc2V0SGFuZGxlcnNbdHlwZV0pO1xuICAgICAgICByZXR1cm4ge1xuICAgICAgICAgICAgcGtnTmFtZU9yZGVyOiB0aGlzLnNvcnRQa2dOYW1lV2lkdGhQcmlvcml0eShwa2dOYW1lcyksXG4gICAgICAgICAgICBoYW5kbGVzOiB0aGlzLmFzc2V0SGFuZGxlcnNbdHlwZV0sXG4gICAgICAgIH07XG4gICAgfVxufVxuXG5leHBvcnQgY29uc3QgcGx1Z2luTWFuYWdlciA9IG5ldyBQbHVnaW5NYW5hZ2VyKCk7XG4iXX0=