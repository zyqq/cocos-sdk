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
const path_1 = require("path");
const utils_1 = __importDefault(require("./base/utils"));
const console_1 = require("./base/console");
const utils_2 = require("./assets/utils");
const server_1 = require("../server");
const global_1 = require("../global");
const scripting_1 = __importDefault(require("./scripting"));
const scene_1 = require("./scene");
/**
 * 启动器，主要用于整合各个模块的初始化和关闭流程
 * 默认支持几种启动方式：单独导入项目、单独启动项目、单独构建项目
 */
class Launcher {
    projectPath;
    _init = false;
    _import = false;
    constructor(projectPath) {
        this.projectPath = projectPath;
        // 初始化日志系统
        console_1.newConsole.init((0, path_1.join)(this.projectPath, 'temp', 'logs'), true);
        console_1.newConsole.record();
    }
    async init() {
        if (this._init) {
            return;
        }
        this._init = true;
        /**
         * 初始化一些基础模块信息
         */
        utils_1.default.Path.register('project', {
            label: '项目',
            path: this.projectPath,
        });
        const { configurationManager } = await Promise.resolve().then(() => __importStar(require('./configuration')));
        await configurationManager.initialize(this.projectPath);
        // 初始化项目信息
        const { default: Project } = await Promise.resolve().then(() => __importStar(require('./project')));
        await Project.open(this.projectPath);
        // 初始化引擎
        const { initEngine } = await Promise.resolve().then(() => __importStar(require('./engine')));
        await initEngine(global_1.GlobalPaths.enginePath, this.projectPath);
        console.log('initEngine success');
    }
    /**
     * 导入资源
     */
    async import() {
        if (this._import) {
            return;
        }
        this._import = true;
        await this.init();
        // 在导入资源之前，初始化 scripting 模块，才能正常导入编译脚本
        const { Engine } = await Promise.resolve().then(() => __importStar(require('./engine')));
        await scripting_1.default.initialize(this.projectPath, global_1.GlobalPaths.enginePath, Engine.getConfig().includeModules);
        // 启动以及初始化资源数据库
        const { startupAssetDB } = await Promise.resolve().then(() => __importStar(require('./assets')));
        await startupAssetDB();
    }
    /**
     * 启动项目
     */
    async startup(port) {
        await this.import();
        await (0, server_1.startServer)(port);
        // 启动场景进程
        await (0, scene_1.startupScene)(global_1.GlobalPaths.enginePath, this.projectPath);
        // 初始化构建
        const { init: initBuilder, startup } = await Promise.resolve().then(() => __importStar(require('./builder')));
        await initBuilder();
        await startup();
    }
    /**
     * 构建，主要是作为命令行构建的入口
     * @param platform
     * @param options
     */
    async build(platform, options) {
        global_1.GlobalConfig.mode = 'simple';
        await this.import();
        if (!options.logDest) {
            options.logDest = (0, path_1.join)(this.projectPath, 'temp/build', (0, utils_2.getCurrentLocalTime)() + '.log');
        }
        // 先导入项目
        await this.import();
        // 执行构建流程
        const { init, build } = await Promise.resolve().then(() => __importStar(require('./builder')));
        await init(platform);
        return await build(platform, options);
    }
    static async make(platform, dest) {
        global_1.GlobalConfig.mode = 'simple';
        const { init, executeBuildStageTask } = await Promise.resolve().then(() => __importStar(require('./builder')));
        await init(platform);
        return await executeBuildStageTask('command make', 'make', {
            platform,
            dest,
        });
    }
    static async run(platform, dest) {
        global_1.GlobalConfig.mode = 'simple';
        const { init, executeBuildStageTask } = await Promise.resolve().then(() => __importStar(require('./builder')));
        await init(platform);
        return await executeBuildStageTask('command run', 'run', {
            platform,
            dest,
        });
    }
    async close() {
        // 停止场景进程
        try {
            const { sceneWorker } = await Promise.resolve().then(() => __importStar(require('./scene/main-process/scene-worker')));
            await sceneWorker.stop();
        } catch (e) {
            console.warn('stop scene worker failed:', e.message);
        }
        // 重置资源配置
        try {
            const assetConfig = await Promise.resolve().then(() => __importStar(require('./assets/asset-config')));
            if (assetConfig.default && assetConfig.default.reset) {
                assetConfig.default.reset();
            }
        } catch (e) {
            console.warn('reset asset config failed:', e.message);
        }
        // 清理配置注册表
        try {
            const { configurationRegistry } = await Promise.resolve().then(() => __importStar(require('./configuration')));
            const instances = configurationRegistry.getInstances();
            const moduleNames = Object.keys(instances);
            for (const moduleName of moduleNames) {
                await configurationRegistry.unregister(moduleName);
            }
        } catch (e) {
            console.warn('clear configuration registry failed:', e.message);
        }
        // 清理协议注册
        try {
            utils_1.default.Path.unregister('project');
        } catch (e) {
            console.warn('unregister protocol failed:', e.message);
        }
        // 重置 ScriptManager (包括 PackerDriver)
        try {
            const scripting = await Promise.resolve().then(() => __importStar(require('./scripting')));
            if (scripting.default && scripting.default.reset) {
                scripting.default.reset();
            }
        } catch (e) {
            console.warn('reset scripting failed:', e.message);
        }
        // 重置 Engine
        try {
            const { Engine } = await Promise.resolve().then(() => __importStar(require('./engine')));
            if (Engine && Engine.reset) {
                Engine.reset();
            }
        } catch (e) {
            console.warn('reset engine failed:', e.message);
        }
        // 重置 AssetDBManager
        try {
            const { assetDBManager } = await Promise.resolve().then(() => __importStar(require('./assets')));
            if (assetDBManager && assetDBManager.reset) {
                assetDBManager.reset();
            }
        } catch (e) {
            console.warn('reset assetDBManager failed:', e.message);
        }
        // 保存项目配置
        const { default: Project } = await Promise.resolve().then(() => __importStar(require('./project')));
        await Project.close();
        // 重置 Launcher 状态
        this._init = false;
        this._import = false;
        console.log('[Launcher] close completed, all modules reset');
    }
}
exports.default = Launcher;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibGF1bmNoZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi9zcmMvY29yZS9sYXVuY2hlci50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUFBLCtCQUE0QjtBQUU1Qix5REFBaUM7QUFDakMsNENBQTRDO0FBQzVDLDBDQUFxRDtBQUNyRCxzQ0FBd0M7QUFDeEMsc0NBQXNEO0FBQ3RELDREQUFvQztBQUNwQyxtQ0FBdUM7QUFHdkM7OztHQUdHO0FBQ0gsTUFBcUIsUUFBUTtJQUNqQixXQUFXLENBQVM7SUFFcEIsS0FBSyxHQUFHLEtBQUssQ0FBQztJQUNkLE9BQU8sR0FBRyxLQUFLLENBQUM7SUFFeEIsWUFBWSxXQUFtQjtRQUMzQixJQUFJLENBQUMsV0FBVyxHQUFHLFdBQVcsQ0FBQztRQUMvQixVQUFVO1FBQ1Ysb0JBQVUsQ0FBQyxJQUFJLENBQUMsSUFBQSxXQUFJLEVBQUMsSUFBSSxDQUFDLFdBQVcsRUFBRSxNQUFNLEVBQUUsTUFBTSxDQUFDLEVBQUUsSUFBSSxDQUFDLENBQUM7UUFDOUQsb0JBQVUsQ0FBQyxNQUFNLEVBQUUsQ0FBQztJQUN4QixDQUFDO0lBRU8sS0FBSyxDQUFDLElBQUk7UUFDZCxJQUFJLElBQUksQ0FBQyxLQUFLLEVBQUUsQ0FBQztZQUNiLE9BQU87UUFDWCxDQUFDO1FBQ0QsSUFBSSxDQUFDLEtBQUssR0FBRyxJQUFJLENBQUM7UUFDbEI7O1dBRUc7UUFDSCxlQUFLLENBQUMsSUFBSSxDQUFDLFFBQVEsQ0FBQyxTQUFTLEVBQUU7WUFDM0IsS0FBSyxFQUFFLElBQUk7WUFDWCxJQUFJLEVBQUUsSUFBSSxDQUFDLFdBQVc7U0FDekIsQ0FBQyxDQUFDO1FBQ0gsTUFBTSxFQUFFLG9CQUFvQixFQUFFLEdBQUcsd0RBQWEsaUJBQWlCLEdBQUMsQ0FBQztRQUNqRSxNQUFNLG9CQUFvQixDQUFDLFVBQVUsQ0FBQyxJQUFJLENBQUMsV0FBVyxDQUFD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TUFBTSxxQkFBcUIsQ0FBQyxjQUFjLEVBQUUsTUFBTSxFQUFFO1lBQ3ZELFFBQVE7WUFDUixJQUFJO1NBQ1AsQ0FBQyxDQUFDO0lBQ1AsQ0FBQztJQUVELE1BQU0sQ0FBQyxLQUFLLENBQUMsR0FBRyxDQUFDLFFBQWtCLEVBQUUsSUFBWTtRQUM3QyxxQkFBWSxDQUFDLElBQUksR0FBRyxRQUFRLENBQUM7UUFDN0IsTUFBTSxFQUFFLElBQUksRUFBRSxxQkFBcUIsRUFBRSxHQUFHLHdEQUFhLFdBQVcsR0FBQyxDQUFDO1FBQ2xFLE1BQU0sSUFBSSxDQUFDLFFBQVEsQ0FBQyxDQUFDO1FBQ3JCLE9BQU8sTUFBTSxxQkFBcUIsQ0FBQyxhQUFhLEVBQUUsS0FBSyxFQUFFO1lBQ3JELFFBQVE7WUFDUixJQUFJO1NBQ1AsQ0FBQyxDQUFDO0lBQ1AsQ0FBQztJQUVELEtBQUssQ0FBQyxLQUFLO1FBQ1AsU0FBUztRQUNULE1BQU0sRUFBRSxPQUFPLEVBQUUsT0FBTyxFQUFFLEdBQUcsd0RBQWEsV0FBVyxHQUFDLENBQUM7UUFDdkQsTUFBTSxPQUFPLENBQUMsS0FBSyxFQUFFLENBQUM7UUFDdEIsb0NBQW9DO0lBQ3hDLENBQUM7Q0FDSjtBQWhIRCwyQkFnSEMiLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyBqb2luIH0gZnJvbSAncGF0aCc7XG5pbXBvcnQgeyBJQnVpbGRDb21tYW5kT3B0aW9uLCBQbGF0Zm9ybSB9IGZyb20gJy4vYnVpbGRlci9AdHlwZXMvcHJvdGVjdGVkJztcbmltcG9ydCB1dGlscyBmcm9tICcuL2Jhc2UvdXRpbHMnO1xuaW1wb3J0IHsgbmV3Q29uc29sZSB9IGZyb20gJy4vYmFzZS9jb25zb2xlJztcbmltcG9ydCB7IGdldEN1cnJlbnRMb2NhbFRpbWUgfSBmcm9tICcuL2Fzc2V0cy91dGlscyc7XG5pbXBvcnQgeyBzdGFydFNlcnZlciB9IGZyb20gJy4uL3NlcnZlcic7XG5pbXBvcnQgeyBHbG9iYWxDb25maWcsIEdsb2JhbFBhdGhzIH0gZnJvbSAnLi4vZ2xvYmFsJztcbmltcG9ydCBzY3JpcHRpbmcgZnJvbSAnLi9zY3JpcHRpbmcnO1xuaW1wb3J0IHsgc3RhcnR1cFNjZW5lIH0gZnJvbSAnLi9zY2VuZSc7XG5cblxuLyoqXG4gKiDlkK/liqjlmajvvIzkuLvopoHnlKjkuo7mlbTlkIjlkITkuKrmqKHlnZfnmoTliJ3lp4vljJblkozlhbPpl63mtYHnqItcbiAqIOm7mOiupOaUr+aMgeWHoOenjeWQr+WKqOaWueW8j++8muWNleeLrOWvvOWFpemhueebruOAgeWNleeLrOWQr+WKqOmhueebruOAgeWNleeLrOaehOW7uumhueebrlxuICovXG5leHBvcnQgZGVmYXVsdCBjbGFzcyBMYXVuY2hlciB7XG4gICAgcHJpdmF0ZSBwcm9qZWN0UGF0aDogc3RyaW5nO1xuXG4gICAgcHJpdmF0ZSBfaW5pdCA9IGZhbHNlO1xuICAgIHByaXZhdGUgX2ltcG9ydCA9IGZhbHNlO1xuXG4gICAgY29uc3RydWN0b3IocHJvamVjdFBhdGg6IHN0cmluZykge1xuICAgICAgICB0aGlzLnByb2plY3RQYXRoID0gcHJvamVjdFBhdGg7XG4gICAgICAgIC8vIOWIneWni+WMluaXpeW/l+ezu+e7n1xuICAgICAgICBuZXdDb25zb2xlLmluaXQoam9pbih0aGlzLnByb2plY3RQYXRoLCAndGVtcCcsICdsb2dzJyksIHRydWUpO1xuICAgICAgICBuZXdDb25zb2xlLnJlY29yZCgpO1xuICAgIH1cblxuICAgIHByaXZhdGUgYXN5bmMgaW5pdCgpIHtcbiAgICAgICAgaWYgKHRoaXMuX2luaXQpIHtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgICB0aGlzLl9pbml0ID0gdHJ1ZTtcbiAgICAgICAgLyoqXG4gICAgICAgICAqIOWIneWni+WMluS4gOS6m+WfuuehgOaooeWdl+S/oeaBr1xuICAgICAgICAgKi9cbiAgICAgICAgdXRpbHMuUGF0aC5yZWdpc3RlcigncHJvamVjdCcsIHtcbiAgICAgICAgICAgIGxhYmVsOiAn6aG555uuJyxcbiAgICAgICAgICAgIHBhdGg6IHRoaXMucHJvamVjdFBhdGgsXG4gICAgICAgIH0pO1xuICAgICAgICBjb25zdCB7IGNvbmZpZ3VyYXRpb25NYW5hZ2VyIH0gPSBhd2FpdCBpbXBvcnQoJy4vY29uZmlndXJhdGlvbicpO1xuICAgICAgICBhd2FpdCBjb25maWd1cmF0aW9uTWFuYWdlci5pbml0aWFsaXplKHRoaXMucHJvamVjdFBhdGgpO1xuICAgICAgICAvLyDliJ3lp4vljJbpobnnm67kv6Hmga9cbiAgICAgICAgY29uc3QgeyBkZWZhdWx0OiBQcm9qZWN0IH0gPSBhd2FpdCBpbXBvcnQoJy4vcHJvamVjdCcpO1xuICAgICAgICBhd2FpdCBQcm9qZWN0Lm9wZW4odGhpcy5wcm9qZWN0UGF0aCk7XG4gICAgICAgIC8vIOWIneWni+WMluW8leaTjlxuICAgICAgICBjb25zdCB7IGluaXRFbmdpbmUgfSA9IGF3YWl0IGltcG9ydCgnLi9lbmdpbmUnKTtcbiAgICAgICAgYXdhaXQgaW5pdEVuZ2luZShHbG9iYWxQYXRocy5lbmdpbmVQYXRoLCB0aGlzLnByb2plY3RQYXRoKTtcbiAgICAgICAgY29uc29sZS5sb2coJ2luaXRFbmdpbmUgc3VjY2VzcycpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOWvvOWFpei1hOa6kFxuICAgICAqL1xuICAgIGFzeW5jIGltcG9ydCgpIHtcbiAgICAgICAgaWYgKHRoaXMuX2ltcG9ydCkge1xuICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICB9XG4gICAgICAgIHRoaXMuX2ltcG9ydCA9IHRydWU7XG4gICAgICAgIGF3YWl0IHRoaXMuaW5pdCgpO1xuICAgICAgICAvLyDlnKjlr7zlhaXotYTmupDkuYvliY3vvIzliJ3lp4vljJYgc2NyaXB0aW5nIOaooeWdl++8jOaJjeiDveato+W4uOWvvOWFpee8luivkeiEmuacrFxuICAgICAgICBjb25zdCB7IEVuZ2luZSB9ID0gYXdhaXQgaW1wb3J0KCcuL2VuZ2luZScpO1xuICAgICAgICBhd2FpdCBzY3JpcHRpbmcuaW5pdGlhbGl6ZSh0aGlzLnByb2plY3RQYXRoLCBHbG9iYWxQYXRocy5lbmdpbmVQYXRoLCBFbmdpbmUuZ2V0Q29uZmlnKCkuaW5jbHVkZU1vZHVsZXMpO1xuICAgICAgICAvLyDlkK/liqjku6Xlj4rliJ3lp4vljJbotYTmupDmlbDmja7lupNcbiAgICAgICAgY29uc3QgeyBzdGFydHVwQXNzZXREQiB9ID0gYXdhaXQgaW1wb3J0KCcuL2Fzc2V0cycpO1xuICAgICAgICBhd2FpdCBzdGFydHVwQXNzZXREQigpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOWQr+WKqOmhueebrlxuICAgICAqL1xuICAgIGFzeW5jIHN0YXJ0dXAocG9ydD86IG51bWJlcikge1xuICAgICAgICBhd2FpdCB0aGlzLmltcG9ydCgpO1xuICAgICAgICBhd2FpdCBzdGFydFNlcnZlcihwb3J0KTtcbiAgICAgICAgLy8g5ZCv5Yqo5Zy65pmv6L+b56iLXG4gICAgICAgIGF3YWl0IHN0YXJ0dXBTY2VuZShHbG9iYWxQYXRocy5lbmdpbmVQYXRoLCB0aGlzLnByb2plY3RQYXRoKTtcbiAgICAgICAgLy8g5Yid5aeL5YyW5p6E5bu6XG4gICAgICAgIGNvbnN0IHsgaW5pdDogaW5pdEJ1aWxkZXIsIHN0YXJ0dXAgfSA9IGF3YWl0IGltcG9ydCgnLi9idWlsZGVyJyk7XG4gICAgICAgIGF3YWl0IGluaXRCdWlsZGVyKCk7XG4gICAgICAgIGF3YWl0IHN0YXJ0dXAoKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDmnoTlu7rvvIzkuLvopoHmmK/kvZzkuLrlkb3ku6TooYzmnoTlu7rnmoTlhaXlj6NcbiAgICAgKiBAcGFyYW0gcGxhdGZvcm1cbiAgICAgKiBAcGFyYW0gb3B0aW9uc1xuICAgICAqL1xuICAgIGFzeW5jIGJ1aWxkKHBsYXRmb3JtOiBQbGF0Zm9ybSwgb3B0aW9uczogUGFydGlhbDxJQnVpbGRDb21tYW5kT3B0aW9uPikge1xuICAgICAgICBHbG9iYWxDb25maWcubW9kZSA9ICdzaW1wbGUnO1xuICAgICAgICBhd2FpdCB0aGlzLmltcG9ydCgpO1xuICAgICAgICBpZiAoIW9wdGlvbnMubG9nRGVzdCkge1xuICAgICAgICAgICAgb3B0aW9ucy5sb2dEZXN0ID0gam9pbih0aGlzLnByb2plY3RQYXRoLCAndGVtcC9idWlsZCcsIGdldEN1cnJlbnRMb2NhbFRpbWUoKSArICcubG9nJyk7XG4gICAgICAgIH1cbiAgICAgICAgLy8g5YWI5a+85YWl6aG555uuXG4gICAgICAgIGF3YWl0IHRoaXMuaW1wb3J0KCk7XG4gICAgICAgIC8vIOaJp+ihjOaehOW7uua1geeoi1xuICAgICAgICBjb25zdCB7IGluaXQsIGJ1aWxkIH0gPSBhd2FpdCBpbXBvcnQoJy4vYnVpbGRlcicpO1xuICAgICAgICBhd2FpdCBpbml0KHBsYXRmb3JtKTtcbiAgICAgICAgcmV0dXJuIGF3YWl0IGJ1aWxkKHBsYXRmb3JtLCBvcHRpb25zKTtcbiAgICB9XG5cbiAgICBzdGF0aWMgYXN5bmMgbWFrZShwbGF0Zm9ybTogUGxhdGZvcm0sIGRlc3Q6IHN0cmluZykge1xuICAgICAgICBHbG9iYWxDb25maWcubW9kZSA9ICdzaW1wbGUnO1xuICAgICAgICBjb25zdCB7IGluaXQsIGV4ZWN1dGVCdWlsZFN0YWdlVGFzayB9ID0gYXdhaXQgaW1wb3J0KCcuL2J1aWxkZXInKTtcbiAgICAgICAgYXdhaXQgaW5pdChwbGF0Zm9ybSk7XG4gICAgICAgIHJldHVybiBhd2FpdCBleGVjdXRlQnVpbGRTdGFnZVRhc2soJ2NvbW1hbmQgbWFrZScsICdtYWtlJywge1xuICAgICAgICAgICAgcGxhdGZvcm0sXG4gICAgICAgICAgICBkZXN0LFxuICAgICAgICB9KTtcbiAgICB9XG5cbiAgICBzdGF0aWMgYXN5bmMgcnVuKHBsYXRmb3JtOiBQbGF0Zm9ybSwgZGVzdDogc3RyaW5nKSB7XG4gICAgICAgIEdsb2JhbENvbmZpZy5tb2RlID0gJ3NpbXBsZSc7XG4gICAgICAgIGNvbnN0IHsgaW5pdCwgZXhlY3V0ZUJ1aWxkU3RhZ2VUYXNrIH0gPSBhd2FpdCBpbXBvcnQoJy4vYnVpbGRlcicpO1xuICAgICAgICBhd2FpdCBpbml0KHBsYXRmb3JtKTtcbiAgICAgICAgcmV0dXJuIGF3YWl0IGV4ZWN1dGVCdWlsZFN0YWdlVGFzaygnY29tbWFuZCBydW4nLCAncnVuJywge1xuICAgICAgICAgICAgcGxhdGZvcm0sXG4gICAgICAgICAgICBkZXN0LFxuICAgICAgICB9KTtcbiAgICB9XG5cbiAgICBhc3luYyBjbG9zZSgpIHtcbiAgICAgICAgLy8g5L+d5a2Y6aG555uu6YWN572uXG4gICAgICAgIGNvbnN0IHsgZGVmYXVsdDogUHJvamVjdCB9ID0gYXdhaXQgaW1wb3J0KCcuL3Byb2plY3QnKTtcbiAgICAgICAgYXdhaXQgUHJvamVjdC5jbG9zZSgpO1xuICAgICAgICAvLyAtLS0tLSBUT0RPIOWPr+iDveacieeahOabtOWkmuWFtuS7luaooeWdl+eahOS/neWtmOmUgOavgeaTjeS9nCAtLS0tXG4gICAgfVxufSJdfQ==