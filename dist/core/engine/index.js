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
exports.Engine = void 0;
exports.initEngine = initEngine;
const fs_extra_1 = __importDefault(require("fs-extra"));
const path_1 = require("path");
const configuration_1 = require("../configuration");
const assets_1 = require("../assets");
const layerMask = [];
for (let i = 0; i <= 19; i++) {
    layerMask[i] = 1 << i;
}
const Backends = {
    'physics-cannon': 'cannon.js',
    'physics-ammo': 'bullet',
    'physics-builtin': 'builtin',
    'physics-physx': 'physx',
};
const Backends2D = {
    'physics-2d-box2d': 'box2d',
    'physics-2d-box2d-wasm': 'box2d-wasm',
    'physics-2d-builtin': 'builtin',
};
// TODO issue 记录： https://github.com/cocos/3d-tasks/issues/18489 后续完善
// 后处理管线模块的开关，在图像设置那边处理 (说是 3.9 会彻底删除)
// 所以界面上的 勾选动作 和 状态判断 都要忽略这个列表的数据，从 3.8.6 开始我将这个 ignoreKeys 改成 ignoreModules 从 视图层移到主进程
// 直接在数据源上过滤掉，减少 视图层的判断
const ignoreModules = ['custom-pipeline-post-process'];
class EngineManager {
    _init = false;
    _info = {
        version: '3.8.8',
        tmpDir: '',
        typescript: {
            path: '',
            type: 'builtin',
            builtin: '',
        },
        native: {
            path: '',
            type: 'builtin',
            builtin: '',
        }
    };
    _config = this.defaultConfig;
    _configInstance;
    get defaultConfig() {
        return {
            includeModules: [
                '2d',
                '3d',
                'affine-transform',
                'animation',
                'audio',
                'base',
                'custom-pipeline',
                'dragon-bones',
                'gfx-webgl',
                'graphics',
                'intersection-2d',
                'light-probe',
                'marionette',
                'mask',
                'particle',
                'particle-2d',
                'physics-2d-box2d',
                'physics-ammo',
                'primitive',
                'profiler',
                'rich-text',
                'skeletal-animation',
                'spine-3.8',
                'terrain',
                'tiled-map',
                'tween',
                'ui',
                'ui-skew',
                'video',
                'websocket',
                'webview'
            ],
            flags: {
                LOAD_BULLET_MANUALLY: false,
                LOAD_SPINE_MANUALLY: false
            },
            physicsConfig: {
                gravity: { x: 0, y: -10, z: 0 },
                allowSleep: true,
                sleepThreshold: 0.1,
                autoSimulation: true,
                fixedTimeStep: 1 / 60,
                maxSubSteps: 1,
                defaultMaterial: '',
                useNodeChains: true,
                collisionMatrix: { 0: 1 },
                physicsEngine: '',
                physX: {
                    notPackPhysXLibs: false,
                    multiThread: false,
                    subThreadCount: 0,
                    epsilon: 0.0001,
                },
            },
            highQuality: false,
            customLayers: [],
            sortingLayers: [],
            macroCustom: [],
            // TODO 从 engine 内初始化
            macroConfig: {
                ENABLE_TILEDMAP_CULLING: true,
                TOUCH_TIMEOUT: 5000,
                ENABLE_TRANSPARENT_CANVAS: false,
                ENABLE_WEBGL_ANTIALIAS: true,
                ENABLE_FLOAT_OUTPUT: false,
                CLEANUP_IMAGE_CACHE: false,
                ENABLE_MULTI_TOUCH: true,
                MAX_LABEL_CANVAS_POOL_SIZE: 20,
                ENABLE_WEBGL_HIGHP_STRUCT_VALUES: false,
                BATCHER2D_MEM_INCREMENT: 144
            },
            customJointTextureLayouts: [],
            splashScreen: {
                displayRatio: 1,
                totalTime: 2000,
                logo: {
                    type: 'default',
                    image: ''
                },
                background: {
                    type: 'default',
                    color: {
                        x: 0.0156862745098039,
                        y: 0.0352941176470588,
                        z: 0.0392156862745098,
                        w: 1
                    },
                    image: ''
                },
                watermarkLocation: 'default',
                autoFit: true
            },
            designResolution: {
                width: 1280,
                height: 720,
                fitWidth: true,
                fitHeight: false
            },
            downloadMaxConcurrency: 15,
            renderPipeline: 'fd8ec536-a354-4a17-9c74-4f3883c378c8',
        };
    }
    /**
     * TODO init data in register project modules
     */
    moduleConfigCache = {
        moduleDependMap: {}, // 依赖关系
        moduleDependedMap: {}, // 被依赖的关系
        nativeCodeModules: [], // 原生模块(构建功能需要用到)
        moduleCmakeConfig: {}, // 模块的 cmake 配置 3.8.6 从 moduleConfig 挪到这边
        features: {}, // 引擎提供的所有选项(包括选项的 options)
        // 用于界面渲染的数据
        moduleTreeDump: {
            default: {},
            categories: {},
        },
        ignoreModules: ignoreModules,
        envLimitModule: {}, // 记录有环境限制的模块数据
    };
    get type() {
        return this._config.includeModules.includes('3d') ? '3d' : '2d';
    }
    getInfo() {
        if (!this._init) {
            throw new Error('Engine not init');
        }
        return this._info;
    }
    getConfig(useDefault) {
        if (useDefault) {
            return this.defaultConfig;
        }
        if (!this._init) {
            throw new Error('Engine not init');
        }
        return this._config;
    }
    // TODO 对外开发一些 compile 已写好的接口
    /**
     * TODO 初始化配置等
     */
    async init(enginePath) {
        if (this._init) {
            return this;
        }
        this._info.typescript.builtin = this._info.typescript.path = enginePath;
        this._info.native.builtin = this._info.native.path = (0, path_1.join)(enginePath, 'native');
        this._info.version = await Promise.resolve(`${(0, path_1.join)(enginePath, 'package.json')}`).then(s => __importStar(require(s))).then((pkg) => pkg.version);
        this._info.tmpDir = (0, path_1.join)(enginePath, '.temp');
        const configInstance = await configuration_1.configurationRegistry.register('engine', this.defaultConfig);
        this._configInstance = configInstance;
        this._init = true;
        await this.updateConfig();
        return this;
    }
    async updateConfig() {
        const projectConfig = await this._configInstance.get();
        this._config = projectConfig;
        if (!projectConfig.configs || Object.keys(projectConfig.configs).length === 0) {
            return this;
        }
        const globalConfigKey = projectConfig.globalConfigKey || Object.keys(projectConfig.configs)[0];
        this._config.includeModules = projectConfig.configs[globalConfigKey].includeModules;
        this._config.flags = projectConfig.configs[globalConfigKey].flags;
        this._config.noDeprecatedFeatures = projectConfig.configs[globalConfigKey].noDeprecatedFeatures;
    }
    async importEditorExtensions() {
        // @ts-ignore
        globalThis.EditorExtends = await Promise.resolve().then(() => __importStar(require('./editor-extends')));
        // 注意：目前 utils 用的是 UUID，EditorExtends 用的是 Uuid 
        // @ts-ignore
        globalThis.EditorExtends.UuidUtils.compressUuid = globalThis.EditorExtends.UuidUtils.compressUUID;
    }
    async initEditorExtensions() {
        // @ts-ignore
        globalThis.EditorExtends.init();
    }
    /**
     * 加载以及初始化引擎环境
     * @param info 初始化引擎数据
     * @param onBeforeGameInit - 在初始化之前需要做的工作
     * @param onAfterGameInit - 在初始化之后需要做的工作
     */
    async initEngine(info, onBeforeGameInit, onAfterGameInit) {
        const { default: preload } = await Promise.resolve().then(() => __importStar(require('cc/preload')));
        await this.importEditorExtensions();
        await preload({
            engineRoot: this._info.typescript.path,
            engineDev: (0, path_1.join)(this._info.typescript.path, 'bin', '.cache', 'dev-cli'),
            writablePath: info.writablePath,
            requiredModules: [
                'cc',
                'cc/editor/populate-internal-constants',
                'cc/editor/serialization',
                'cc/editor/new-gen-anim',
                'cc/editor/embedded-player',
                'cc/editor/reflection-probe',
                'cc/editor/lod-group-utils',
                'cc/editor/material',
                'cc/editor/2d-misc',
                'cc/editor/offline-mappings',
                'cc/editor/custom-pipeline',
                'cc/editor/animation-clip-migration',
                'cc/editor/exotic-animation',
                'cc/editor/color-utils',
            ]
        });
        await this.initEditorExtensions();
        const modules = this.getConfig().includeModules || [];
        const { physicsConfig, macroConfig, customLayers, sortingLayers, highQuality } = this.getConfig();
        const bundles = assets_1.assetManager.queryAssets({ isBundle: true }).map((item) => item.meta?.userData?.bundleName ?? item.name);
        const builtinAssets = info.serverURL && await this.queryInternalAssetList(this.getInfo().typescript.path);
        const defaultConfig = {
            debugMode: cc.debug.DebugMode.WARN,
            overrideSettings: {
                engine: {
                    builtinAssets: builtinAssets || [],
                    macros: macroConfig,
                    sortingLayers,
                    customLayers: customLayers.map((layer) => {
                        const index = layerMask.findIndex((num) => { return layer.value === num; });
                        return {
                            name: layer.name,
                            bit: index,
                        };
                    }),
                },
                profiling: {
                    showFPS: false,
                },
                screen: {
                    frameRate: 30,
                    exactFitScreen: true,
                },
                rendering: {
                    renderMode: 3,
                    highQualityMode: highQuality,
                },
                physics: {
                    ...physicsConfig,
                    // 物理引擎如果没有明确设置，默认是开启的，因此需要明确定义为false
                    enabled: !!info.serverURL ? true : false,
                },
                assets: {
                    importBase: info.importBase,
                    nativeBase: info.nativeBase,
                    remoteBundles: ['internal', 'main'].concat(bundles),
                    server: info.serverURL,
                }
            },
            exactFitScreen: true,
        };
        cc.physics.selector.runInEditor = true;
        if (onBeforeGameInit) {
            await onBeforeGameInit();
        }
        await cc.game.init(defaultConfig);
        if (onAfterGameInit) {
            await onAfterGameInit();
        }
        let backend = 'builtin';
        let backend2d = 'builtin';
        modules.forEach((module) => {
            if (module in Backends) {
                // @ts-ignore
                backend = Backends[module];
            }
            else if (module in Backends2D) {
                // @ts-ignore
                backend2d = Backends2D[module];
            }
        });
        // 切换物理引擎
        cc.physics.selector.switchTo(backend);
        // 禁用计算，避免刚体在tick的时候生效
        // cc.physics.PhysicsSystem.instance.enable = false;
        // @ts-ignore
        // window.cc.internal.physics2d.selector.switchTo(backend2d);
        return this;
    }
    async queryInternalAssetList(enginePath) {
        // 添加引擎依赖的预加载内置资源到主包内
        const ccConfigJson = await fs_extra_1.default.readJSON((0, path_1.join)(enginePath, 'cc.config.json'));
        const internalAssets = [];
        for (const featureName in ccConfigJson.features) {
            if (ccConfigJson.features[featureName].dependentAssets) {
                internalAssets.push(...ccConfigJson.features[featureName].dependentAssets);
            }
        }
        return Array.from(new Set(internalAssets));
    }
    /**
     * TODO
     * @returns
     */
    queryModuleConfig() {
        return this.moduleConfigCache;
    }
    /**
     * 重置 Engine 状态，用于项目切换
     */
    reset() {
        this._init = false;
        this._config = this.defaultConfig;
        this._configInstance = undefined;
        console.log('[Engine] reset completed');
    }
}
const Engine = new EngineManager();
exports.Engine = Engine;
/**
 * 初始化 engine
 * @param enginePath
 * @param projectPath
 * @param serverURL
 */
async function initEngine(enginePath, projectPath, serverURL) {
    await Engine.init(enginePath);
    // 这里 importBase 与 nativeBase 用服务器是为了让服务器转换资源真实存放的路径
    await Engine.initEngine({
        serverURL: serverURL,
        importBase: serverURL ?? (0, path_1.join)(projectPath, 'library'),
        nativeBase: serverURL ?? (0, path_1.join)(projectPath, 'library'),
        writablePath: (0, path_1.join)(projectPath, 'temp'),
    });
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5kZXguanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvY29yZS9lbmdpbmUvaW5kZXgudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBc1lBLGdDQVNDO0FBL1lELHdEQUEyQjtBQUkzQiwrQkFBNEI7QUFDNUIsb0RBQTZFO0FBQzdFLHNDQUF5QztBQWF6QyxNQUFNLFNBQVMsR0FBYSxFQUFFLENBQUM7QUFDL0IsS0FBSyxJQUFJLENBQUMsR0FBRyxDQUFDLEVBQUUsQ0FBQyxJQUFJLEVBQUUsRUFBRSxDQUFDLEVBQUUsRUFBRSxDQUFDO0lBQzNCLFNBQVMsQ0FBQyxDQUFDLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxDQUFDO0FBQzFCLENBQUM7QUFFRCxNQUFNLFFBQVEsR0FBRztJQUNiLGdCQUFnQixFQUFFLFdBQVc7SUFDN0IsY0FBYyxFQUFFLFFBQVE7SUFDeEIsaUJBQWlCLEVBQUUsU0FBUztJQUM1QixlQUFlLEVBQUUsT0FBTztDQUMzQixDQUFDO0FBRUYsTUFBTSxVQUFVLEdBQUc7SUFDZixrQkFBa0IsRUFBRSxPQUFPO0lBQzNCLHVCQUF1QixFQUFFLFlBQVk7SUFDckMsb0JBQW9CLEVBQUUsU0FBUztDQUNsQyxDQUFDO0FBRUYscUVBQXFFO0FBQ3JFLHNDQUFzQztBQUN0Qyx1RkFBdUY7QUFDdkYsdUJBQXVCO0FBQ3ZCLE1BQU0sYUFBYSxHQUFHLENBQUMsOEJBQThCLENBQUMsQ0FBQztBQUN2RCxNQUFNLGFBQWE7SUFDUCxLQUFLLEdBQVksS0FBSyxDQUFDO0lBQ3ZCLEtBQUssR0FBZTtRQUN4QixPQUFPLEVBQUUsT0FBTztRQUNoQixNQUFNLEVBQUUsRUFBRTtRQUNWLFVBQVUsRUFBRTtZQUNSLElBQUksRUFBRSxFQUFFO1lBQ1IsSUFBSSxFQUFFLFNBQVM7WUFDZixPQUFPLEVBQUUsRUFBRTtTQUNkO1FBQ0QsTUFBTSxFQUFFO1lBQ0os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LFdBQUksRUFBQyxXQUFXLEVBQUUsU0FBUyxDQUFDO1FBQ3JELFlBQVksRUFBRSxJQUFBLFdBQUksRUFBQyxXQUFXLEVBQUUsTUFBTSxDQUFDO0tBQzFDLENBQUMsQ0FBQztBQUNQLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgZnNlIGZyb20gJ2ZzLWV4dHJhJztcbmltcG9ydCB7IEVuZ2luZUluZm8gfSBmcm9tICcuL0B0eXBlcy9wdWJsaWMnO1xuaW1wb3J0IHsgSUVuZ2luZUNvbmZpZywgSUVuZ2luZVByb2plY3RDb25maWcsIElJbml0RW5naW5lSW5mbyB9IGZyb20gJy4vQHR5cGVzL2NvbmZpZyc7XG5pbXBvcnQgeyBJTW9kdWxlQ29uZmlnIH0gZnJvbSAnLi9AdHlwZXMvbW9kdWxlcyc7XG5pbXBvcnQgeyBqb2luIH0gZnJvbSAncGF0aCc7XG5pbXBvcnQgeyBjb25maWd1cmF0aW9uUmVnaXN0cnksIElCYXNlQ29uZmlndXJhdGlvbiB9IGZyb20gJy4uL2NvbmZpZ3VyYXRpb24nO1xuaW1wb3J0IHsgYXNzZXRNYW5hZ2VyIH0gZnJvbSAnLi4vYXNzZXRzJztcblxuLyoqXG4gKiDmlbTlkIggZW5naW5lIOeahOS4gOS6m+e8luivkeOAgemFjee9ruivu+WPluetieWKn+iDvVxuICovXG5cbmV4cG9ydCBpbnRlcmZhY2UgSUVuZ2luZSB7XG4gICAgZ2V0SW5mbygpOiBFbmdpbmVJbmZvO1xuICAgIGdldENvbmZpZygpOiBJRW5naW5lQ29uZmlnO1xuICAgIGluaXQoZW5naW5lUGF0aDogc3RyaW5nKTogUHJvbWlzZTx0aGlzPjtcbiAgICBpbml0RW5naW5lKGluZm86IElJbml0RW5naW5lSW5mbyk6IFByb21pc2U8dGhpcz47XG59XG5cbmNvbnN0IGxheWVyTWFzazogbnVtYmVyW10gPSBbXTtcbmZvciAobGV0IGkgPSAwOyBpIDw9IDE5OyBpKyspIHtcbiAgICBsYXllck1hc2tbaV0gPSAxIDw8IGk7XG59XG5cbmNvbnN0IEJhY2tlbmRzID0ge1xuICAgICdwaHlzaWNzLWNhbm5vbic6ICdjYW5ub24uanMnLFxuICAgICdwaHlzaWNzLWFtbW8nOiAnYnVsbGV0JyxcbiAgICAncGh5c2ljcy1idWlsdGluJzogJ2J1aWx0aW4nLFxuICAgICdwaHlzaWNzLXBoeXN4JzogJ3BoeXN4Jyxcbn07XG5cbmNvbnN0IEJhY2tlbmRzMkQgPSB7XG4gICAgJ3BoeXNpY3MtMmQtYm94MmQnOiAnYm94MmQnLFxuICAgICdwaHlzaWNzLTJkLWJveDJkLXdhc20nOiAnYm94MmQtd2FzbScsXG4gICAgJ3BoeXNpY3MtMmQtYnVpbHRpbic6ICdidWlsdGluJyxcbn07XG5cbi8vIFRPRE8gaXNzdWUg6K6w5b2V77yaIGh0dHBzOi8vZ2l0aHViLmNvbS9jb2Nvcy8zZC10YXNrcy9pc3N1ZXMvMTg0ODkg5ZCO57ut5a6M5ZaEXG4vLyDlkI7lpITnkIbnrqHnur/mqKHlnZfnmoTlvIDlhbPvvIzlnKjlm77lg4/orr7nva7pgqPovrnlpITnkIYgKOivtOaYryAzLjkg5Lya5b275bqV5Yig6ZmkKVxuLy8g5omA5Lul55WM6Z2i5LiK55qEIOWLvumAieWKqOS9nCDlkowg54q25oCB5Yik5patIOmDveimgeW/veeVpei/meS4quWIl+ihqOeahOaVsOaNru+8jOS7jiAzLjguNiDlvIDlp4vmiJHlsIbov5nkuKogaWdub3JlS2V5cyDmlLnmiJAgaWdub3JlTW9kdWxlcyDku44g6KeG5Zu+5bGC56e75Yiw5Li76L+b56iLXG4vLyDnm7TmjqXlnKjmlbDmja7mupDkuIrov4fmu6TmjonvvIzlh4/lsJEg6KeG5Zu+5bGC55qE5Yik5patXG5jb25zdCBpZ25vcmVNb2R1bGVzID0gWydjdXN0b20tcGlwZWxpbmUtcG9zdC1wcm9jZXNzJ107XG5jbGFzcyBFbmdpbmVNYW5hZ2VyIGltcGxlbWVudHMgSUVuZ2luZSB7XG4gICAgcHJpdmF0ZSBfaW5pdDogYm9vbGVhbiA9IGZhbHNlO1xuICAgIHByaXZhdGUgX2luZm86IEVuZ2luZUluZm8gPSB7XG4gICAgICAgIHZlcnNpb246ICczLjguOCcsXG4gICAgICAgIHRtcERpcjogJycsXG4gICAgICAgIHR5cGVzY3JpcHQ6IHtcbiAgICAgICAgICAgIHBhdGg6ICcnLFxuICAgICAgICAgICAgdHlwZTogJ2J1aWx0aW4nLFxuICAgICAgICAgICAgYnVpbHRpbjogJycsXG4gICAgICAgIH0sXG4gICAgICAgIG5hdGl2ZToge1xuICAgICAgICAgICAgcGF0aDogJycsXG4gICAgICAgICAgICB0eXBlOiAnYnVpbHRpbicsXG4gICAgICAgICAgICBidWlsdGluOiAnJyxcbiAgICAgICAgfVxuICAgIH07XG4gICAgcHJpdmF0ZSBfY29uZmlnOiBJRW5naW5lQ29uZmlnID0gdGhpcy5kZWZhdWx0Q29uZmlnO1xuICAgIHByaXZhdGUgX2NvbmZpZ0luc3RhbmNlITogSUJhc2VDb25maWd1cmF0aW9uO1xuXG4gICAgcHJpdmF0ZSBnZXQgZGVmYXVsdENvbmZpZygpOiBJRW5naW5lQ29uZmlnIHtcbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgIGluY2x1ZGVNb2R1bGVzOiBbXG4gICAgICAgICAgICAgICAgJzJkJyxcbiAgICAgICAgICAgICAgICAnM2QnLFxuICAgICAgICAgICAgICAgICdhZmZpbmUtdHJhbnNmb3JtJyxcbiAgICAgICAgICAgICAgICAnYW5pbWF0aW9uJyxcbiAgICAgICAgICAgICAgICAnYXVkaW8nLFxuICAgICAgICAgICAgICAgICdiYXNlJyxcbiAgICAgICAgICAgICAgICAnY3VzdG9tLXBpcGVsaW5lJyxcbiAgICAgICAgICAgICAgICAnZHJhZ29uLWJvbmVzJyxcbiAgICAgICAgICAgICAgICAnZ2Z4LXdlYmdsJyxcbiAgICAgICAgICAgICAgICAnZ3JhcGhpY3MnLFxuICAgICAgICAgICAgICAgICdpbnRlcnNlY3Rpb24tMmQnLFxuICAgICAgICAgICAgICAgICdsaWdodC1wcm9iZScsXG4gICAgICAgICAgICAgICAgJ21hcmlvbmV0dGUnLFxuICAgICAgICAgICAgICAgICdtYXNrJyxcbiAgICAgICAgICAgICAgICAncGFydGljbGUnLFxuICAgICAgICAgICAgICAgICdwYXJ0aWNsZS0yZCcsXG4gICAgICAgICAgICAgICAgJ3BoeXNpY3MtMmQtYm94MmQnLFxuICAgICAgICAgICAgICAgICdwaHlzaWNzLWFtbW8nLFxuICAgICAgICAgICAgICAgICdwcmltaXRpdmUnLFxuICAgICAgICAgICAgICAgICdwcm9maWxlcicsXG4gICAgICAgICAgICAgICAgJ3JpY2gtdGV4dCcsXG4gICAgICAgICAgICAgICAgJ3NrZWxldGFsLWFuaW1hdGlvbicsXG4gICAgICAgICAgICAgICAgJ3NwaW5lLTMuOCcsXG4gICAgICAgICAgICAgICAgJ3RlcnJhaW4nLFxuICAgICAgICAgICAgICAgICd0aWxlZC1tYXAnLFxuICAgICAgICAgICAgICAgICd0d2VlbicsXG4gICAgICAgICAgICAgICAgJ3VpJyxcbiAgICAgICAgICAgICAgICAndWktc2tldycsXG4gICAgICAgICAgICAgICAgJ3ZpZGVvJyxcbiAgICAgICAgICAgICAgICAnd2Vic29ja2V0JyxcbiAgICAgICAgICAgICAgICAnd2VidmlldydcbiAgICAgICAgICAgIF0sXG4gICAgICAgICAgICBmbGFnczoge1xuICAgICAgICAgICAgICAgIExPQURfQlVMTEVUX01BTlVBTExZOiBmYWxzZSxcbiAgICAgICAgICAgICAgICBMT0FEX1NQSU5FX01BTlVBTExZOiBmYWxzZVxuICAgICAgICAgICAgfSxcbiAgICAgICAgICAgIHBoeXNpY3NDb25maWc6IHtcbiAgICAgICAgICAgICAgICBncmF2aXR5OiB7IHg6IDAsIHk6IC0xMCwgejogMCB9LFxuICAgICAgICAgICAgICAgIGFsbG93U2xlZXA6IHRydWUsXG4gICAgICAgICAgICAgICAgc2xlZXBUaHJlc2hvbGQ6IDAuMSxcbiAgICAgICAgICAgICAgICBhdXRvU2ltdWxhdGlvbjogdHJ1ZSxcbiAgICAgICAgICAgICAgICBmaXhlZFRpbWVTdGVwOiAxIC8gNjAsXG4gICAgICAgICAgICAgICAgbWF4U3ViU3RlcHM6IDEsXG4gICAgICAgICAgICAgICAgZGVmYXVsdE1hdGVyaWFsOiAnJyxcbiAgICAgICAgICAgICAgICB1c2VOb2RlQ2hhaW5zOiB0cnVlLFxuICAgICAgICAgICAgICAgIGNvbGxpc2lvbk1hdHJpeDogeyAwOiAxIH0sXG4gICAgICAgICAgICAgICAgcGh5c2ljc0VuZ2luZTogJycsXG4gICAgICAgICAgICAgICAgcGh5c1g6IHtcbiAgICAgICAgICAgICAgICAgICAgbm90UGFja1BoeXNYTGliczogZmFsc2UsXG4gICAgICAgICAgICAgICAgICAgIG11bHRpVGhyZWFkOiBmYWxzZSxcbiAgICAgICAgICAgICAgICAgICAgc3ViVGhyZWFkQ291bnQ6IDAsXG4gICAgICAgICAgICAgICAgICAgIGVwc2lsb246IDAuMDAwMSxcbiAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgfSxcbiAgICAgICAgICAgIGhpZ2hRdWFsaXR5OiBmYWxzZSxcbiAgICAgICAgICAgIGN1c3RvbUxheWVyczogW10sXG4gICAgICAgICAgICBzb3J0aW5nTGF5ZXJzOiBbXSxcbiAgICAgICAgICAgIG1hY3JvQ3VzdG9tOiBbXSxcbiAgICAgICAgICAgIC8vIFRPRE8g5LuOIGVuZ2luZSDlhoXliJ3lp4vljJZcbiAgICAgICAgICAgIG1hY3JvQ29uZmlnOiB7XG4gICAgICAgICAgICAgICAgRU5BQkxFX1RJTEVETUFQX0NVTExJTkc6IHRydWUsXG4gICAgICAgICAgICAgICAgVE9VQ0hfVElNRU9VVDogNTAwMCxcbiAgICAgICAgICAgICAgICBFTkFCTEVfVFJBTlNQQVJFTlRfQ0FOVkFTOiBmYWxzZSxcbiAgICAgICAgICAgICAgICBFTkFCTEVfV0VCR0xfQU5USUFMSUFTOiB0cnVlLFxuICAgICAgICAgICAgICAgIEVOQUJMRV9GTE9BVF9PVVRQVVQ6IGZhbHNlLFxuICAgICAgICAgICAgICAgIENMRUFOVVBfSU1BR0VfQ0FDSEU6IGZhbHNlLFxuICAgICAgICAgICAgICAgIEVOQUJMRV9NVUxUSV9UT1VDSDogdHJ1ZSxcbiAgICAgICAgICAgICAgICBNQVhfTEFCRUxfQ0FOVkFTX1BPT0xfU0laRTogMjAsXG4gICAgICAgICAgICAgICAgRU5BQkxFX1dFQkdMX0hJR0hQX1NUUlVDVF9WQUxVRVM6IGZhbHNlLFxuICAgICAgICAgICAgICAgIEJBVENIRVIyRF9NRU1fSU5DUkVNRU5UOiAxNDRcbiAgICAgICAgICAgIH0sXG4gICAgICAgICAgICBjdXN0b21Kb2ludFRleHR1cmVMYXlvdXRzOiBbXSxcbiAgICAgICAgICAgIHNwbGFzaFNjcmVlbjoge1xuICAgICAgICAgICAgICAgIGRpc3BsYXlSYXRpbzogMSxcbiAgICAgICAgICAgICAgICB0b3RhbFRpbWU6IDIwMDAsXG4gICAgICAgICAgICAgICAgbG9nbzoge1xuICAgICAgICAgICAgICAgICAgICB0eXBlOiAnZGVmYXVsdCcsXG4gICAgICAgICAgICAgICAgICAgIGltYWdlOiAnJ1xuICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICAgICAgYmFja2dyb3VuZDoge1xuICAgICAgICAgICAgICAgICAgICB0eXBlOiAnZGVmYXVsdCcsXG4gICAgICAgICAgICAgICAgICAgIGNvbG9yOiB7XG4gICAgICAgICAgICAgICAgICAgICAgICB4OiAwLjAxNTY4NjI3NDUwOTgwMzksXG4gICAgICAgICAgICAgICAgICAgICAgICB5OiAwLjAzNTI5NDExNzY0NzA1ODgsXG4gICAgICAgICAgICAgICAgICAgICAgICB6OiAwLjAzOTIxNTY4NjI3NDUwOTgsXG4gICAgICAgICAgICAgICAgICAgICAgICB3OiAxXG4gICAgICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICAgICAgICAgIGltYWdlOiAnJ1xuICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICAgICAgd2F0ZXJtYXJrTG9jYXRpb246ICdkZWZhdWx0JyxcbiAgICAgICAgICAgICAgICBhdXRvRml0OiB0cnVlXG4gICAgICAgICAgICB9LFxuICAgICAgICAgICAgZGVzaWduUmVzb2x1dGlvbjoge1xuICAgICAgICAgICAgICAgIHdpZHRoOiAxMjgwLFxuICAgICAgICAgICAgICAgIGhlaWdodDogNzIwLFxuICAgICAgICAgICAgICAgIGZpdFdpZHRoOiB0cnVlLFxuICAgICAgICAgICAgICAgIGZpdEhlaWdodDogZmFsc2VcbiAgICAgICAgICAgIH0sXG4gICAgICAgICAgICBkb3dubG9hZE1heENvbmN1cnJlbmN5OiAxNSxcbiAgICAgICAgICAgIHJlbmRlclBpcGVsaW5lOiAnZmQ4ZWM1MzYtYTM1NC00YTE3LTljNzQtNGYzODgzYzM3OGM4JyxcbiAgICAgICAgfTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBUT0RPIGluaXQgZGF0YSBpbiByZWdpc3RlciBwcm9qZWN0IG1vZHVsZXNcbiAgICAgKi9cbiAgICBwcml2YXRlIG1vZHVsZUNvbmZpZ0NhY2hlOiBJTW9kdWxlQ29uZmlnID0ge1xuICAgICAgICBtb2R1bGVEZXBlbmRNYXA6IHt9LCAvLyDkvp3otZblhbPns7tcbiAgICAgICAgbW9kdWxlRGVwZW5kZWRNYXA6IHt9LCAvLyDooqvkvp3otZbnmoTlhbPns7tcbiAgICAgICAgbmF0aXZlQ29kZU1vZHVsZXM6IFtdLCAvLyDljp/nlJ/mqKHlnZco5p6E5bu65Yqf6IO96ZyA6KaB55So5YiwKVxuICAgICAgICBtb2R1bGVDbWFrZUNvbmZpZzoge30sIC8vIOaooeWdl+eahCBjbWFrZSDphY3nva4gMy44LjYg5LuOIG1vZHVsZUNvbmZpZyDmjKrliLDov5novrlcbiAgICAgICAgZmVhdHVyZXM6IHt9LCAvLyDlvJXmk47mj5DkvpvnmoTmiYDmnInpgInpobko5YyF5ous6YCJ6aG555qEIG9wdGlvbnMpXG4gICAgICAgIC8vIOeUqOS6jueVjOmdoua4suafk+eahOaVsOaNrlxuICAgICAgICBtb2R1bGVUcmVlRHVtcDoge1xuICAgICAgICAgICAgZGVmYXVsdDoge30sXG4gICAgICAgICAgICBjYXRlZ29yaWVzOiB7fSxcbiAgICAgICAgfSxcbiAgICAgICAgaWdub3JlTW9kdWxlczogaWdub3JlTW9kdWxlcyxcbiAgICAgICAgZW52TGltaXRNb2R1bGU6IHt9LCAvLyDorrDlvZXmnInnjq/looPpmZDliLbnmoTmqKHlnZfmlbDmja5cbiAgICB9O1xuXG4gICAgZ2V0IHR5cGUoKSB7XG4gICAgICAgIHJldHVybiB0aGlzLl9jb25maWcuaW5jbHVkZU1vZHVsZXMuaW5jbHVkZXMoJzNkJykgPyAnM2QnIDogJzJkJztcbiAgICB9XG5cbiAgICBnZXRJbmZvKCkge1xuICAgICAgICBpZiAoIXRoaXMuX2luaXQpIHtcbiAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcignRW5naW5lIG5vdCBpbml0Jyk7XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIHRoaXMuX2luZm87XG4gICAgfVxuXG4gICAgZ2V0Q29uZmlnKHVzZURlZmF1bHQ/OiBib29sZWFuKTogSUVuZ2luZUNvbmZpZyB7XG4gICAgICAgIGlmICh1c2VEZWZhdWx0KSB7XG4gICAgICAgICAgICByZXR1cm4gdGhpcy5kZWZhdWx0Q29uZmlnO1xuICAgICAgICB9XG4gICAgICAgIGlmICghdGhpcy5faW5pdCkge1xuICAgICAgICAgICAgdGhyb3cgbmV3IEVycm9yKCdFbmdpbmUgbm90IGluaXQnKTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gdGhpcy5fY29uZmlnO1xuICAgIH1cblxuICAgIC8vIFRPRE8g5a+55aSW5byA5Y+R5LiA5LqbIGNvbXBpbGUg5bey5YaZ5aW955qE5o6l5Y+jXG5cbiAgICAvKipcbiAgICAgKiBUT0RPIOWIneWni+WMlumFjee9ruetiVxuICAgICAqL1xuICAgIGFzeW5jIGluaXQoZW5naW5lUGF0aDogc3RyaW5nKSB7XG4gICAgICAgIGlmICh0aGlzLl9pbml0KSB7XG4gICAgICAgICAgICByZXR1cm4gdGhpcztcbiAgICAgICAgfVxuICAgICAgICB0aGlzLl9pbmZvLnR5cGVzY3JpcHQuYnVpbHRpbiA9IHRoaXMuX2luZm8udHlwZXNjcmlwdC5wYXRoID0gZW5naW5lUGF0aDtcbiAgICAgICAgdGhpcy5faW5mby5uYXRpdmUuYnVpbHRpbiA9IHRoaXMuX2luZm8ubmF0aXZlLnBhdGggPSBqb2luKGVuZ2luZVBhdGgsICduYXRpdmUnKTtcbiAgICAgICAgdGhpcy5faW5mby52ZXJzaW9uID0gYXdhaXQgaW1wb3J0KGpvaW4oZW5naW5lUGF0aCwgJ3BhY2thZ2UuanNvbicpKS50aGVuKChwa2cpID0+IHBrZy52ZXJzaW9uKTtcbiAgICAgICAgdGhpcy5faW5mby50bXBEaXIgPSBqb2luKGVuZ2luZVBhdGgsICcudGVtcCcpO1xuICAgICAgICBjb25zdCBjb25maWdJbnN0YW5jZSA9IGF3YWl0IGNvbmZpZ3VyYXRpb25SZWdpc3RyeS5yZWdpc3RlcignZW5naW5lJywgdGhpcy5kZWZhdWx0Q29uZmlnKTtcbiAgICAgICAgdGhpcy5fY29uZmlnSW5zdGFuY2UgPSBjb25maWdJbnN0YW5jZTtcbiAgICAgICAgdGhpcy5faW5pdCA9IHRydWU7XG4gICAgICAgIGF3YWl0IHRoaXMudXBkYXRlQ29uZmlnKCk7XG4gICAgICAgIHJldHVybiB0aGlzO1xuICAgIH1cblxuICAgIGFzeW5jIHVwZGF0ZUNvbmZpZygpIHtcbiAgICAgICAgY29uc3QgcHJvamVjdENvbmZpZyA9IGF3YWl0IHRoaXMuX2NvbmZpZ0luc3RhbmNlLmdldDxJRW5naW5lUHJvamVjdENvbmZpZz4oKTtcbiAgICAgICAgdGhpcy5fY29uZmlnID0gcHJvamVjdENvbmZpZztcbiAgICAgICAgaWYgKCFwcm9qZWN0Q29uZmlnLmNvbmZpZ3MgfHwgT2JqZWN0LmtleXMocHJvamVjdENvbmZpZy5jb25maWdzKS5sZW5ndGggPT09IDApIHtcbiAgICAgICAgICAgIHJldHVybiB0aGlzO1xuICAgICAgICB9XG4gICAgICAgIGNvbnN0IGdsb2JhbENvbmZpZ0tleSA9IHByb2plY3RDb25maWcuZ2xvYmFsQ29uZmlnS2V5IHx8IE9iamVjdC5rZXlzKHByb2plY3RDb25maWcuY29uZmlncylbMF07XG4gICAgICAgIHRoaXMuX2NvbmZpZy5pbmNsdWRlTW9kdWxlcyA9IHByb2plY3RDb25maWcuY29uZmlnc1tnbG9iYWxDb25maWdLZXldLmluY2x1ZGVNb2R1bGVzO1xuICAgICAgICB0aGlzLl9jb25maWcuZmxhZ3MgPSBwcm9qZWN0Q29uZmlnLmNvbmZpZ3NbZ2xvYmFsQ29uZmlnS2V5XS5mbGFncztcbiAgICAgICAgdGhpcy5fY29uZmlnLm5vRGVwcmVjYXRlZEZlYXR1cmVzID0gcHJvamVjdENvbmZpZy5jb25maWdzW2dsb2JhbENvbmZpZ0tleV0ubm9EZXByZWNhdGVkRmVhdHVyZXM7XG4gICAgfVxuXG4gICAgYXN5bmMgaW1wb3J0RWRpdG9yRXh0ZW5zaW9ucygpIHtcblxuICAgICAgICAvLyBAdHMtaWdub3JlXG4gICAgICAgIGdsb2JhbFRoaXMuRWRpdG9yRXh0ZW5kcyA9IGF3YWl0IGltcG9ydCgnLi9lZGl0b3ItZXh0ZW5kcycpO1xuICAgICAgICAvLyDms6jmhI/vvJrnm67liY0gdXRpbHMg55So55qE5pivIFVVSUTvvIxFZGl0b3JFeHRlbmRzIOeUqOeahOaYryBVdWlkIFxuICAgICAgICAvLyBAdHMtaWdub3JlXG4gICAgICAgIGdsb2JhbFRoaXMuRWRpdG9yRXh0ZW5kcy5VdWlkVXRpbHMuY29tcHJlc3NVdWlkID0gZ2xvYmFsVGhpcy5FZGl0b3JFeHRlbmRzLlV1aWRVdGlscy5jb21wcmVzc1VVSUQ7XG4gICAgfVxuXG4gICAgYXN5bmMgaW5pdEVkaXRvckV4dGVuc2lvbnMoKSB7XG4gICAgICAgIC8vIEB0cy1pZ25vcmVcbiAgICAgICAgZ2xvYmFsVGhpcy5FZGl0b3JFeHRlbmRzLmluaXQoKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDliqDovb3ku6Xlj4rliJ3lp4vljJblvJXmk47njq/looNcbiAgICAgKiBAcGFyYW0gaW5mbyDliJ3lp4vljJblvJXmk47mlbDmja5cbiAgICAgKiBAcGFyYW0gb25CZWZvcmVHYW1lSW5pdCAtIOWcqOWIneWni+WMluS5i+WJjemcgOimgeWBmueahOW3peS9nFxuICAgICAqIEBwYXJhbSBvbkFmdGVyR2FtZUluaXQgLSDlnKjliJ3lp4vljJbkuYvlkI7pnIDopoHlgZrnmoTlt6XkvZxcbiAgICAgKi9cbiAgICBhc3luYyBpbml0RW5naW5lKGluZm86IElJbml0RW5naW5lSW5mbywgb25CZWZvcmVHYW1lSW5pdD86ICgpID0+IFByb21pc2U8dm9pZD4sIG9uQWZ0ZXJHYW1lSW5pdD86ICgpID0+IFByb21pc2U8dm9pZD4pIHtcbiAgICAgICAgY29uc3QgeyBkZWZhdWx0OiBwcmVsb2FkIH0gPSBhd2FpdCBpbXBvcnQoJ2NjL3ByZWxvYWQnKTtcbiAgICAgICAgYXdhaXQgdGhpcy5pbXBvcnRFZGl0b3JFeHRlbnNpb25zKCk7XG4gICAgICAgIGF3YWl0IHByZWxvYWQoe1xuICAgICAgICAgICAgZW5naW5lUm9vdDogdGhpcy5faW5mby50eXBlc2NyaXB0LnBhdGgsXG4gICAgICAgICAgICBlbmdpbmVEZXY6IGpvaW4odGhpcy5faW5mby50eXBlc2NyaXB0LnBhdGgsICdiaW4nLCAnLmNhY2hlJywgJ2Rldi1jbGknKSxcbiAgICAgICAgICAgIHdyaXRhYmxlUGF0aDogaW5mby53cml0YWJsZVBhdGgsXG4gICAgICAgICAgICByZXF1aXJlZE1vZHVsZXM6IFtcbiAgICAgICAgICAgICAgICAnY2MnLFxuICAgICAgICAgICAgICAgICdjYy9lZGl0b3IvcG9wdWxhdGUtaW50ZXJuYWwtY29uc3RhbnRzJyxcbiAgICAgICAgICAgICAgICAnY2MvZWRpdG9yL3NlcmlhbGl6YXRpb24nLFxuICAgICAgICAgICAgICAgICdjYy9lZGl0b3IvbmV3LWdlbi1hbmltJyxcbiAgICAgICAgICAgICAgICAnY2MvZWRpdG9yL2VtYmVkZGVkLXBsYXllcicsXG4gICAgICAgICAgICAgICAgJ2NjL2VkaXRvci9yZWZsZWN0aW9uLXByb2JlJyxcbiAgICAgICAgICAgICAgICAnY2MvZWRpdG9yL2xvZC1ncm91cC11dGlscycsXG4gICAgICAgICAgICAgICAgJ2NjL2VkaXRvci9tYXRlcmlhbCcsXG4gICAgICAgICAgICAgICAgJ2NjL2VkaXRvci8yZC1taXNjJyxcbiAgICAgICAgICAgICAgICAnY2MvZWRpdG9yL29mZmxpbmUtbWFwcGluZ3MnLFxuICAgICAgICAgICAgICAgICdjYy9lZGl0b3IvY3VzdG9tLXBpcGVsaW5lJyxcbiAgICAgICAgICAgICAgICAnY2MvZWRpdG9yL2FuaW1hdGlvbi1jbGlwLW1pZ3JhdGlvbicsXG4gICAgICAgICAgICAgICAgJ2NjL2VkaXRvci9leG90aWMtYW5pbWF0aW9uJyxcbiAgICAgICAgICAgICAgICAnY2MvZWRpdG9yL2NvbG9yLXV0aWxzJyxcbiAgICAgICAgICAgIF1cbiAgICAgICAgfSk7XG4gICAgICAgIGF3YWl0IHRoaXMuaW5pdEVkaXRvckV4dGVuc2lvbnMoKTtcblxuICAgICAgICBjb25zdCBtb2R1bGVzID0gdGhpcy5nZXRDb25maWcoKS5pbmNsdWRlTW9kdWxlcyB8fCBbXTtcbiAgICAgICAgY29uc3QgeyBwaHlzaWNzQ29uZmlnLCBtYWNyb0NvbmZpZywgY3VzdG9tTGF5ZXJzLCBzb3J0aW5nTGF5ZXJzLCBoaWdoUXVhbGl0eSB9ID0gdGhpcy5nZXRDb25maWcoKTtcbiAgICAgICAgY29uc3QgYnVuZGxlcyA9IGFzc2V0TWFuYWdlci5xdWVyeUFzc2V0cyh7IGlzQnVuZGxlOiB0cnVlIH0pLm1hcCgoaXRlbTogYW55KSA9PiBpdGVtLm1ldGE/LnVzZXJEYXRhPy5idW5kbGVOYW1lID8/IGl0ZW0ubmFtZSk7XG4gICAgICAgIGNvbnN0IGJ1aWx0aW5Bc3NldHMgPSBpbmZvLnNlcnZlclVSTCAmJiBhd2FpdCB0aGlzLnF1ZXJ5SW50ZXJuYWxBc3NldExpc3QodGhpcy5nZXRJbmZvKCkudHlwZXNjcmlwdC5wYXRoKTtcbiAgICAgICAgY29uc3QgZGVmYXVsdENvbmZpZyA9IHtcbiAgICAgICAgICAgIGRlYnVnTW9kZTogY2MuZGVidWcuRGVidWdNb2RlLldBUk4sXG4gICAgICAgICAgICBvdmVycmlkZVNldHRpbmdzOiB7XG4gICAgICAgICAgICAgICAgZW5naW5lOiB7XG4gICAgICAgICAgICAgICAgICAgIGJ1aWx0aW5Bc3NldHM6IGJ1aWx0aW5Bc3NldHMgfHwgW10sXG4gICAgICAgICAgICAgICAgICAgIG1hY3JvczogbWFjcm9Db25maWcsXG4gICAgICAgICAgICAgICAgICAgIHNvcnRpbmdMYXllcnMsXG4gICAgICAgICAgICAgICAgICAgIGN1c3RvbUxheWVyczogY3VzdG9tTGF5ZXJzLm1hcCgobGF5ZXI6IGFueSkgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgaW5kZXggPSBsYXllck1hc2suZmluZEluZGV4KChudW0pID0+IHsgcmV0dXJuIGxheWVyLnZhbHVlID09PSBudW07IH0pO1xuICAgICAgICAgICAgICAgICAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBuYW1lOiBsYXllci5uYW1lLFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIGJpdDogaW5kZXgsXG4gICAgICAgICAgICAgICAgICAgICAgICB9O1xuICAgICAgICAgICAgICAgICAgICB9KSxcbiAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgIHByb2ZpbGluZzoge1xuICAgICAgICAgICAgICAgICAgICBzaG93RlBTOiBmYWxzZSxcbiAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgIHNjcmVlbjoge1xuICAgICAgICAgICAgICAgICAgICBmcmFtZVJhdGU6IDMwLFxuICAgICAgICAgICAgICAgICAgICBleGFjdEZpdFNjcmVlbjogdHJ1ZSxcbiAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgIHJlbmRlcmluZzoge1xuICAgICAgICAgICAgICAgICAgICByZW5kZXJNb2RlOiAzLFxuICAgICAgICAgICAgICAgICAgICBoaWdoUXVhbGl0eU1vZGU6IGhpZ2hRdWFsaXR5LFxuICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICAgICAgcGh5c2ljczoge1xuICAgICAgICAgICAgICAgICAgICAuLi5waHlzaWNzQ29uZmlnLFxuICAgICAgICAgICAgICAgICAgICAvLyDniannkIblvJXmk47lpoLmnpzmsqHmnInmmI7noa7orr7nva7vvIzpu5jorqTmmK/lvIDlkK/nmoTvvIzlm6DmraTpnIDopoHmmI7noa7lrprkuYnkuLpmYWxzZVxuICAgICAgICAgICAgICAgICAgICBlbmFibGVkOiAhIWluZm8uc2VydmVyVVJMID8gdHJ1ZSA6IGZhbHNlLFxuICAgICAgICAgICAgICAgIH0sXG4gICAgICAgICAgICAgICAgYXNzZXRzOiB7XG4gICAgICAgICAgICAgICAgICAgIGltcG9ydEJhc2U6IGluZm8uaW1wb3J0QmFzZSxcbiAgICAgICAgICAgICAgICAgICAgbmF0aXZlQmFzZTogaW5mby5uYXRpdmVCYXNlLFxuICAgICAgICAgICAgICAgICAgICByZW1vdGVCdW5kbGVzOiBbJ2ludGVybmFsJywgJ21haW4nXS5jb25jYXQoYnVuZGxlcyksXG4gICAgICAgICAgICAgICAgICAgIHNlcnZlcjogaW5mby5zZXJ2ZXJVUkwsXG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgfSxcbiAgICAgICAgICAgIGV4YWN0Rml0U2NyZWVuOiB0cnVlLFxuICAgICAgICB9O1xuICAgICAgICBjYy5waHlzaWNzLnNlbGVjdG9yLnJ1bkluRWRpdG9yID0gdHJ1ZTtcbiAgICAgICAgaWYgKG9uQmVmb3JlR2FtZUluaXQpIHtcbiAgICAgICAgICAgIGF3YWl0IG9uQmVmb3JlR2FtZUluaXQoKTtcbiAgICAgICAgfVxuICAgICAgICBhd2FpdCBjYy5nYW1lLmluaXQoZGVmYXVsdENvbmZpZyk7XG4gICAgICAgIGlmIChvbkFmdGVyR2FtZUluaXQpIHtcbiAgICAgICAgICAgIGF3YWl0IG9uQWZ0ZXJHYW1lSW5pdCgpO1xuICAgICAgICB9XG5cbiAgICAgICAgbGV0IGJhY2tlbmQgPSAnYnVpbHRpbic7XG4gICAgICAgIGxldCBiYWNrZW5kMmQgPSAnYnVpbHRpbic7XG4gICAgICAgIG1vZHVsZXMuZm9yRWFjaCgobW9kdWxlOiBzdHJpbmcpID0+IHtcbiAgICAgICAgICAgIGlmIChtb2R1bGUgaW4gQmFja2VuZHMpIHtcbiAgICAgICAgICAgICAgICAvLyBAdHMtaWdub3JlXG4gICAgICAgICAgICAgICAgYmFja2VuZCA9IEJhY2tlbmRzW21vZHVsZV07XG4gICAgICAgICAgICB9IGVsc2UgaWYgKG1vZHVsZSBpbiBCYWNrZW5kczJEKSB7XG4gICAgICAgICAgICAgICAgLy8gQHRzLWlnbm9yZVxuICAgICAgICAgICAgICAgIGJhY2tlbmQyZCA9IEJhY2tlbmRzMkRbbW9kdWxlXTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSk7XG5cbiAgICAgICAgLy8g5YiH5o2i54mp55CG5byV5pOOXG4gICAgICAgIGNjLnBoeXNpY3Muc2VsZWN0b3Iuc3dpdGNoVG8oYmFja2VuZCk7XG4gICAgICAgIC8vIOemgeeUqOiuoeeul++8jOmBv+WFjeWImuS9k+WcqHRpY2vnmoTml7blgJnnlJ/mlYhcbiAgICAgICAgLy8gY2MucGh5c2ljcy5QaHlzaWNzU3lzdGVtLmluc3RhbmNlLmVuYWJsZSA9IGZhbHNlO1xuXG4gICAgICAgIC8vIEB0cy1pZ25vcmVcbiAgICAgICAgLy8gd2luZG93LmNjLmludGVybmFsLnBoeXNpY3MyZC5zZWxlY3Rvci5zd2l0Y2hUbyhiYWNrZW5kMmQpO1xuICAgICAgICByZXR1cm4gdGhpcztcbiAgICB9XG5cbiAgICBhc3luYyBxdWVyeUludGVybmFsQXNzZXRMaXN0KGVuZ2luZVBhdGg6IHN0cmluZykge1xuICAgICAgICAvLyDmt7vliqDlvJXmk47kvp3otZbnmoTpooTliqDovb3lhoXnva7otYTmupDliLDkuLvljIXlhoVcbiAgICAgICAgY29uc3QgY2NDb25maWdKc29uID0gYXdhaXQgZnNlLnJlYWRKU09OKGpvaW4oZW5naW5lUGF0aCwgJ2NjLmNvbmZpZy5qc29uJykpO1xuICAgICAgICBjb25zdCBpbnRlcm5hbEFzc2V0czogc3RyaW5nW10gPSBbXTtcbiAgICAgICAgZm9yIChjb25zdCBmZWF0dXJlTmFtZSBpbiBjY0NvbmZpZ0pzb24uZmVhdHVyZXMpIHtcbiAgICAgICAgICAgIGlmIChjY0NvbmZpZ0pzb24uZmVhdHVyZXNbZmVhdHVyZU5hbWVdLmRlcGVuZGVudEFzc2V0cykge1xuICAgICAgICAgICAgICAgIGludGVybmFsQXNzZXRzLnB1c2goLi4uY2NDb25maWdKc29uLmZlYXR1cmVzW2ZlYXR1cmVOYW1lXS5kZXBlbmRlbnRBc3NldHMpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICAgIHJldHVybiBBcnJheS5mcm9tKG5ldyBTZXQoaW50ZXJuYWxBc3NldHMpKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBUT0RPXG4gICAgICogQHJldHVybnMgXG4gICAgICovXG4gICAgcXVlcnlNb2R1bGVDb25maWcoKSB7XG4gICAgICAgIHJldHVybiB0aGlzLm1vZHVsZUNvbmZpZ0NhY2hlO1xuICAgIH1cbn1cblxuY29uc3QgRW5naW5lID0gbmV3IEVuZ2luZU1hbmFnZXIoKTtcblxuZXhwb3J0IHsgRW5naW5lIH07XG5cbi8qKlxuICog5Yid5aeL5YyWIGVuZ2luZVxuICogQHBhcmFtIGVuZ2luZVBhdGhcbiAqIEBwYXJhbSBwcm9qZWN0UGF0aFxuICogQHBhcmFtIHNlcnZlclVSTFxuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gaW5pdEVuZ2luZShlbmdpbmVQYXRoOiBzdHJpbmcsIHByb2plY3RQYXRoOiBzdHJpbmcsIHNlcnZlclVSTD86IHN0cmluZykge1xuICAgIGF3YWl0IEVuZ2luZS5pbml0KGVuZ2luZVBhdGgpO1xuICAgIC8vIOi/memHjCBpbXBvcnRCYXNlIOS4jiBuYXRpdmVCYXNlIOeUqOacjeWKoeWZqOaYr+S4uuS6huiuqeacjeWKoeWZqOi9rOaNoui1hOa6kOecn+WunuWtmOaUvueahOi3r+W+hFxuICAgIGF3YWl0IEVuZ2luZS5pbml0RW5naW5lKHtcbiAgICAgICAgc2VydmVyVVJMOiBzZXJ2ZXJVUkwsXG4gICAgICAgIGltcG9ydEJhc2U6IHNlcnZlclVSTCA/PyBqb2luKHByb2plY3RQYXRoLCAnbGlicmFyeScpLFxuICAgICAgICBuYXRpdmVCYXNlOiBzZXJ2ZXJVUkwgPz8gam9pbihwcm9qZWN0UGF0aCwgJ2xpYnJhcnknKSxcbiAgICAgICAgd3JpdGFibGVQYXRoOiBqb2luKHByb2plY3RQYXRoLCAndGVtcCcpLFxuICAgIH0pO1xufVxuIl19