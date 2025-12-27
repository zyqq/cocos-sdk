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
Object.defineProperty(exports, "__esModule", { value: true });
exports.title = void 0;
const packer_driver_1 = require("./packer-driver");
const executor_1 = require("@cocos/lib-programming/dist/executor");
const loader_1 = require("@cocos/creator-programming-quick-pack/lib/loader");
const event_emitter_1 = require("./event-emitter");
const node_uuid_1 = require("node-uuid");
exports.title = 'i18n:builder.tasks.load_script';
let executor = null;
class GlobalEnv {
    async record(fn) {
        this.clear();
        this._queue.push(async () => {
            const beforeKeys = Object.keys(globalThis);
            await fn();
            const afterKeys = Object.keys(globalThis);
            for (const afterKey of afterKeys) {
                if (!beforeKeys.includes(afterKey)) {
                    this._incrementalKeys.add(afterKey);
                }
            }
            console.debug(`Incremental keys: ${Array.from(this._incrementalKeys)}`);
        });
        await this.processQueue(); // 处理队列
    }
    clear() {
        this._queue.push(async () => {
            for (const incrementalKey of this._incrementalKeys) {
                delete globalThis[incrementalKey];
            }
            this._incrementalKeys.clear();
        });
    }
    async processQueue() {
        while (this._queue.length > 0) {
            const next = this._queue.shift();
            if (next)
                await next(); // 执行队列中的下一个任务
        }
    }
    _incrementalKeys = new Set();
    _queue = [];
}
const globalEnv = new GlobalEnv();
class ScriptManager {
    on(type, listener) { return event_emitter_1.eventEmitter.on(type, listener); }
    off(type, listener) { return event_emitter_1.eventEmitter.off(type, listener); }
    once(type, listener) { return event_emitter_1.eventEmitter.once(type, listener); }
    _initialized = false;
    /**
     * 重置 ScriptManager 状态，用于项目切换
     */
    reset() {
        this._initialized = false;
        this._pendingCompileTimer = null;
        this._pendingCompileTaskId = null;
        // 重置 executor
        executor = null;
        // 重置 PackerDriver 单例
        packer_driver_1.PackerDriver.reset();
        console.log('[ScriptManager] reset completed');
    }
    _pendingCompileTimer = null;
    _pendingCompileTaskId = null;
    /**
     * 初始化Scripting模块
     * @param projectPath 项目路径
     * @param enginePath 引擎路径
     * @param features 引擎功能特性列表
     */
    async initialize(projectPath, enginePath, features) {
        if (this._initialized) {
            return;
        }
        const packerDriver = await packer_driver_1.PackerDriver.create(projectPath, enginePath);
        await packerDriver.init(features);
        this._initialized = true;
    }
    /**
     * 查询文件的依赖者（谁使用了这个文件）
     * @param path 文件路径
     * @returns 使用该文件的其他文件路径列表
     */
    async queryScriptUsers(path) {
        return packer_driver_1.PackerDriver.getInstance().queryScriptUsers(path);
    }
    /**
     * 查询文件的依赖（这个文件使用了哪些文件）
     * @param path 文件路径
     * @returns 该文件依赖的其他文件路径列表
     */
    async queryScriptDependencies(path) {
        return packer_driver_1.PackerDriver.getInstance().queryScriptDeps(path);
    }
    /**
     * 查询共享配置
     * @returns 共享配置对象
     */
    async querySharedSettings() {
        return packer_driver_1.PackerDriver.getInstance().querySharedSettings();
    }
    /**
     * @param type 变更类型
     * @param uuid 资源UUID
     * @param assetInfo 资源信息
     * @param meta 元数据
     */
    dispatchAssetChange(assetChange) {
        packer_driver_1.PackerDriver.getInstance().dispatchAssetChanges(assetChange);
    }
    /**
     * 调用方需要捕获异常，无异常则编译成功
     * 编译脚本文件
     * @param assetChanges 资源变更列表，如果未提供，则编译上一次缓存的资源变更列表
     */
    async compileScripts(assetChanges) {
        await packer_driver_1.PackerDriver.getInstance().build(assetChanges);
    }
    /**
     *
     * @param delay 延迟时间，单位为毫秒, 同一时间只能有一个延迟编译任务，如果存在则返回已有的任务ID
     * @returns 延迟编译任务的ID，如果存在则返回已有的任务ID
     */
    postCompileScripts(delay) {
        // 如果已经有待执行的延迟任务，取消它
        if (this._pendingCompileTimer) {
            clearTimeout(this._pendingCompileTimer);
        }
        // 如果已有任务ID，继续使用它；否则生成新的
        const taskId = this._pendingCompileTaskId || (0, node_uuid_1.v4)();
        this._pendingCompileTaskId = taskId;
        // 创建新的延迟任务
        this._pendingCompileTimer = setTimeout(async () => {
            if (this.isCompiling()) {
                this.postCompileScripts(delay);
                return taskId;
            }
            this._pendingCompileTimer = null;
            const currentTaskId = this._pendingCompileTaskId;
            this._pendingCompileTaskId = null;
            packer_driver_1.PackerDriver.getInstance().build(undefined, currentTaskId || undefined);
        }, delay);
        return taskId;
    }
    /**
     * 检查编译是否忙碌
     * @returns 是否正在编译
     */
    isCompiling() {
        return packer_driver_1.PackerDriver.getInstance().busy();
    }
    /**
     * 获取当前正在执行的编译任务ID
     * @returns 任务ID，如果没有正在执行的任务则返回null
     */
    getCurrentTaskId() {
        return packer_driver_1.PackerDriver.getInstance().getCurrentTaskId();
    }
    /**
     * 检查目标是否就绪
     * @param targetName 目标名称，如 'editor' 或 'preview'
     * @returns 是否就绪
     */
    isTargetReady(targetName) {
        return packer_driver_1.PackerDriver.getInstance().isReady(targetName) ?? false;
    }
    /**
     * 加载脚本并执行
     * @param scriptUuids 脚本UUID列表
     * @param pluginScripts 插件脚本信息列表
     */
    async loadScript(scriptUuids, pluginScripts = []) {
        if (!scriptUuids.length) {
            console.debug('No script need reload.');
            return;
        }
        console.debug('reload all scripts.');
        // TODO 需要支持按入参按需加载脚本
        await globalEnv.record(async () => {
            if (!executor) {
                console.log(`creating executor ...`);
                const packerDriver = packer_driver_1.PackerDriver.getInstance();
                const serializedPackLoaderContext = packerDriver.getQuickPackLoaderContext('editor').serialize();
                const quickPackLoaderContext = loader_1.QuickPackLoaderContext.deserialize(serializedPackLoaderContext);
                const { loadDynamic } = await Promise.resolve().then(() => __importStar(require('cc/preload')));
                const cceModuleMap = packer_driver_1.PackerDriver.queryCCEModuleMap();
                executor = await executor_1.Executor.create({
                    // @ts-ignore
                    importEngineMod: async (id) => {
                        return await loadDynamic(id);
                    },
                    quickPackLoaderContext,
                    cceModuleMap,
                });
                // eslint-disable-next-line no-undef
                globalThis.self = window;
                executor.addPolyfillFile(require.resolve('@cocos/build-polyfills/prebuilt/editor/bundle'));
            }
            if (!executor) {
                console.error('Failed to init executor');
                return;
            }
            executor.setPluginScripts(pluginScripts);
            await executor.reload();
        });
    }
    /**
     * 查询CCE模块映射
     * @returns CCE模块映射对象
     */
    queryCCEModuleMap() {
        return packer_driver_1.PackerDriver.queryCCEModuleMap();
    }
    /**
     * 获取指定目标的Loader上下文
     * @param targetName 目标名称
     * @returns 序列化后的Loader上下文
     */
    getPackerDriverLoaderContext(targetName) {
        return packer_driver_1.PackerDriver.getInstance().getQuickPackLoaderContext(targetName)?.serialize();
    }
    /**
     * 清除缓存并重新编译
     */
    async clearCacheAndRebuild() {
        await packer_driver_1.PackerDriver.getInstance().clearCache();
    }
    /**
     * 更新数据库信息
     * @param dbInfos 数据库信息列表
     */
    async updateDatabases(dbInfo, dbChangeType) {
        await packer_driver_1.PackerDriver.getInstance().updateDbInfos(dbInfo, dbChangeType);
    }
}
exports.default = new ScriptManager();
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW5kZXguanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvY29yZS9zY3JpcHRpbmcvaW5kZXgudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUEsbURBQStDO0FBQy9DLG1FQUFnRTtBQUNoRSw2RUFBMEY7QUFDMUYsbURBQXVFO0FBRXZFLHlDQUF1QztBQUcxQixRQUFBLEtBQUssR0FBRyxnQ0FBZ0MsQ0FBQztBQUV0RCxJQUFJLFFBQVEsR0FBb0IsSUFBSSxDQUFDO0FBRXJDLE1BQU0sU0FBUztJQUNKLEtBQUssQ0FBQyxNQUFNLENBQUMsRUFBdUI7UUFDdkMsSUFBSSxDQUFDLEtBQUssRUFBRSxDQUFDO1FBQ2IsSUFBSSxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUMsS0FBSyxJQUFJLEVBQUU7WUFDeEIsTUFBTSxVQUFVLEdBQUcsTUFBTSxDQUFDLElBQUksQ0FBQyxVQUFVLENBQUMsQ0FBQztZQUMzQyxNQUFNLEVBQUUsRUFBRSxDQUFDO1lBQ1gsTUFBTSxTQUFTLEdBQUcsTUFBTSxDQUFDLElBQUksQ0FBQyxVQUFVLENBQUMsQ0FBQztZQUMxQyxLQUFLLE1BQU0sUUFBUSxJQUFJLFNBQVMsRUFBRSxDQUFDO2dCQUMvQixJQUFJLENBQUMsVUFBVSxDQUFDLFFBQVEsQ0FBQyxRQUFRLENBQUMsRUFBRSxDQUFDO29CQUNqQyxJQUFJLENBQUMsZ0JBQWdCLENBQUMsR0FBRyxDQUFDLFFBQVEsQ0FBQyxDQUFDO2dCQUN4QyxDQUFDO1lBQ0wsQ0FBQztZQUNELE9BQU8sQ0FBQyxLQUFLLENBQUMscUJBQXFCLEtBQUssQ0FBQyxJQUFJLENBQUMsSUFBSSxDQUFDLGdCQUFnQixDQUFDLEVBQUUsQ0FBQyxDQUFDO1FBQzVFLENBQUMsQ0FBQyxDQUFDO1FBQ0gsTUFBTSxJQUFJLENBQUMsWUFBWSxFQUFFLENBQUMsQ0FBQyxPQUFPO0lBQ3RDLENBQUM7SUFFTyxLQUFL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b0M7Z0JBQ3BDLFVBQVUsQ0FBQyxJQUFJLEdBQUcsTUFBTSxDQUFDO2dCQUN6QixRQUFRLENBQUMsZUFBZSxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsK0NBQStDLENBQUMsQ0FBQyxDQUFDO1lBQy9GLENBQUM7WUFFRCxJQUFJLENBQUMsUUFBUSxFQUFFLENBQUM7Z0JBQ1osT0FBTyxDQUFDLEtBQUssQ0FBQyx5QkFBeUIsQ0FBQyxDQUFDO2dCQUN6QyxPQUFPO1lBQ1gsQ0FBQztZQUNELFFBQVEsQ0FBQyxnQkFBZ0IsQ0FBQyxhQUFhLENBQUMsQ0FBQztZQUN6QyxNQUFNLFFBQVEsQ0FBQyxNQUFNLEVBQUUsQ0FBQztRQUM1QixDQUFDLENBQUMsQ0FBQztJQUNQLENBQUM7SUFFRDs7O09BR0c7SUFDSCxpQkFBaUI7UUFDYixPQUFPLDRCQUFZLENBQUMsaUJBQWlCLEVBQUUsQ0FBQztJQUM1QyxDQUFDO0lBRUQ7Ozs7T0FJRztJQUNILDRCQUE0QixDQUFDLFVBQWtCO1FBQzNDLE9BQU8sNEJBQVksQ0FBQyxXQUFXLEVBQUUsQ0FBQyx5QkFBeUIsQ0FBQyxVQUFVLENBQUMsRUFBRSxTQUFTLEVBQUUsQ0FBQztJQUN6RixDQUFDO0lBRUQ7O09BRUc7SUFDSCxLQUFLLENBQUMsb0JBQW9CO1FBQ3RCLE1BQU0sNEJBQVksQ0FBQyxXQUFXLEVBQUUsQ0FBQyxVQUFVLEVBQUUsQ0FBQztJQUNsRCxDQUFDO0lBRUQ7OztPQUdHO0lBQ0gsS0FBSyxDQUFDLGVBQWUsQ0FBQyxNQUFjLEVBQUUsWUFBMEI7UUFDNUQsTUFBTSw0QkFBWSxDQUFDLFdBQVcsRUFBRSxDQUFDLGFBQWEsQ0FBQyxNQUFNLEVBQUUsWUFBWSxDQUFDLENBQUM7SUFDekUsQ0FBQztDQUVKO0FBRUQsa0JBQWUsSUFBSSxhQUFhLEVBQUUsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbImltcG9ydCB7IENDRU1vZHVsZU1hcCB9IGZyb20gJy4uL2VuZ2luZS9AdHlwZXMvY29uZmlnJztcbmltcG9ydCB7IElQbHVnaW5TY3JpcHRJbmZvLCBTaGFyZWRTZXR0aW5ncyB9IGZyb20gJy4vaW50ZXJmYWNlJztcbmltcG9ydCB7IFBhY2tlckRyaXZlciB9IGZyb20gJy4vcGFja2VyLWRyaXZlcic7XG5pbXBvcnQgeyBFeGVjdXRvciB9IGZyb20gJ0Bjb2Nvcy9saWItcHJvZ3JhbW1pbmcvZGlzdC9leGVjdXRvcic7XG5pbXBvcnQgeyBRdWlja1BhY2tMb2FkZXJDb250ZXh0IH0gZnJvbSAnQGNvY29zL2NyZWF0b3ItcHJvZ3JhbW1pbmctcXVpY2stcGFjay9saWIvbG9hZGVyJztcbmltcG9ydCB7IEN1c3RvbUV2ZW50LCBFdmVudFR5cGUsIGV2ZW50RW1pdHRlciB9IGZyb20gJy4vZXZlbnQtZW1pdHRlcic7XG5pbXBvcnQgeyBBc3NldENoYW5nZUluZm8sIERCQ2hhbmdlVHlwZSB9IGZyb20gJy4vcGFja2VyLWRyaXZlci9hc3NldC1kYi1pbnRlcm9wJztcbmltcG9ydCB7IHY0IGFzIHV1aWQgfSBmcm9tICdub2RlLXV1aWQnO1xuaW1wb3J0IHsgREJJbmZvIH0gZnJvbSAnLi9AdHlwZXMvY29uZmlnLWV4cG9ydCc7XG5cbmV4cG9ydCBjb25zdCB0aXRsZSA9ICdpMThuOmJ1aWxkZXIudGFza3MubG9hZF9zY3JpcHQnO1xuXG5sZXQgZXhlY3V0b3I6IEV4ZWN1dG9yIHwgbnVsbCA9IG51bGw7XG5cbmNsYXNzIEdsb2JhbEVudiB7XG4gICAgcHVibGljIGFzeW5jIHJlY29yZChmbjogKCkgPT4gUHJvbWlzZTx2b2lkPikge1xuICAgICAgICB0aGlzLmNsZWFyKCk7XG4gICAgICAgIHRoaXMuX3F1ZXVlLnB1c2goYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgY29uc3QgYmVmb3JlS2V5cyA9IE9iamVjdC5rZXlzKGdsb2JhbFRoaXMpO1xuICAgICAgICAgICAgYXdhaXQgZm4oKTtcbiAgICAgICAgICAgIGNvbnN0IGFmdGVyS2V5cyA9IE9iamVjdC5rZXlzKGdsb2JhbFRoaXMpO1xuICAgICAgICAgICAgZm9yIChjb25zdCBhZnRlcktleSBvZiBhZnRlcktleXMpIHtcbiAgICAgICAgICAgICAgICBpZiAoIWJlZm9yZUtleXMuaW5jbHVkZXMoYWZ0ZXJLZXkpKSB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMuX2luY3JlbWVudGFsS2V5cy5hZGQoYWZ0ZXJLZXkpO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGNvbnNvbGUuZGVidWcoYEluY3JlbWVudGFsIGtleXM6ICR7QXJyYXkuZnJvbSh0aGlzLl9pbmNyZW1lbnRhbEtleXMpfWApO1xuICAgICAgICB9KTtcbiAgICAgICAgYXdhaXQgdGhpcy5wcm9jZXNzUXVldWUoKTsgLy8g5aSE55CG6Zif5YiXXG4gICAgfVxuXG4gICAgcHJpdmF0ZSBjbGVhcigpIHtcbiAgICAgICAgdGhpcy5fcXVldWUucHVzaChhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IGluY3JlbWVudGFsS2V5IG9mIHRoaXMuX2luY3JlbWVudGFsS2V5cykge1xuICAgICAgICAgICAgICAgIGRlbGV0ZSAoZ2xvYmFsVGhpcyBhcyBhbnkpW2luY3JlbWVudGFsS2V5XTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHRoaXMuX2luY3JlbWVudGFsS2V5cy5jbGVhcigpO1xuICAgICAgICB9KTtcbiAgICB9XG5cbiAgICBwcml2YXRlIGFzeW5jIHByb2Nlc3NRdWV1ZSgpIHtcbiAgICAgICAgd2hpbGUgKHRoaXMuX3F1ZXVlLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGNvbnN0IG5leHQgPSB0aGlzLl9xdWV1ZS5zaGlmdCgpO1xuICAgICAgICAgICAgaWYgKG5leHQpIGF3YWl0IG5leHQoKTsgLy8g5omn6KGM6Zif5YiX5Lit55qE5LiL5LiA5Liq5Lu75YqhXG4gICAgICAgIH1cbiAgICB9XG5cbiAgICBwcml2YXRlIF9pbmNyZW1lbnRhbEtleXMgPSBuZXcgU2V0PHN0cmluZz4oKTtcbiAgICBwcml2YXRlIF9xdWV1ZTogKCgpID0+IFByb21pc2U8dm9pZD4pW10gPSBbXTtcbn1cblxuY29uc3QgZ2xvYmFsRW52ID0gbmV3IEdsb2JhbEVudigpO1xuXG5jbGFzcyBTY3JpcHRNYW5hZ2VyIHtcblxuICAgIG9uKHR5cGU6IEV2ZW50VHlwZSwgbGlzdGVuZXI6IChhcmc6IGFueSkgPT4gdm9pZCk6IEN1c3RvbUV2ZW50IHsgcmV0dXJuIGV2ZW50RW1pdHRlci5vbih0eXBlLCBsaXN0ZW5lcik7IH1cbiAgICBvZmYodHlwZTogRXZlbnRUeXBlLCBsaXN0ZW5lcjogKGFyZzogYW55KSA9PiB2b2lkKTogQ3VzdG9tRXZlbnQgeyByZXR1cm4gZXZlbnRFbWl0dGVyLm9mZih0eXBlLCBsaXN0ZW5lcik7IH1cbiAgICBvbmNlKHR5cGU6IEV2ZW50VHlwZSwgbGlzdGVuZXI6IChhcmc6IGFueSkgPT4gdm9pZCk6IEN1c3RvbUV2ZW50IHsgcmV0dXJuIGV2ZW50RW1pdHRlci5vbmNlKHR5cGUsIGxpc3RlbmVyKTsgfVxuXG4gICAgcHJpdmF0ZSBfaW5pdGlhbGl6ZWQgPSBmYWxzZTtcbiAgICBwcml2YXRlIF9wZW5kaW5nQ29tcGlsZVRpbWVyOiBOb2RlSlMuVGltZW91dCB8IG51bGwgPSBudWxsO1xuICAgIHByaXZhdGUgX3BlbmRpbmdDb21waWxlVGFza0lkOiBzdHJpbmcgfCBudWxsID0gbnVsbDtcblxuICAgIC8qKlxuICAgICAqIOWIneWni+WMllNjcmlwdGluZ+aooeWdl1xuICAgICAqIEBwYXJhbSBwcm9qZWN0UGF0aCDpobnnm67ot6/lvoRcbiAgICAgKiBAcGFyYW0gZW5naW5lUGF0aCDlvJXmk47ot6/lvoRcbiAgICAgKiBAcGFyYW0gZmVhdHVyZXMg5byV5pOO5Yqf6IO954m55oCn5YiX6KGoXG4gICAgICovXG4gICAgYXN5bmMgaW5pdGlhbGl6ZShwcm9qZWN0UGF0aDogc3RyaW5nLCBlbmdpbmVQYXRoOiBzdHJpbmcsIGZlYXR1cmVzOiBzdHJpbmdbXSk6IFByb21pc2U8dm9pZD4ge1xuICAgICAgICBpZiAodGhpcy5faW5pdGlhbGl6ZWQpIHtcbiAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgICBjb25zdCBwYWNrZXJEcml2ZXIgPSBhd2FpdCBQYWNrZXJEcml2ZXIuY3JlYXRlKHByb2plY3RQYXRoLCBlbmdpbmVQYXRoKTtcbiAgICAgICAgYXdhaXQgcGFja2VyRHJpdmVyLmluaXQoZmVhdHVyZXMpO1xuICAgICAgICB0aGlzLl9pbml0aWFsaXplZCA9IHRydWU7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5p+l6K+i5paH5Lu255qE5L6d6LWW6ICF77yI6LCB5L2/55So5LqG6L+Z5Liq5paH5Lu277yJXG4gICAgICogQHBhcmFtIHBhdGgg5paH5Lu26Lev5b6EXG4gICAgICogQHJldHVybnMg5L2/55So6K+l5paH5Lu255qE5YW25LuW5paH5Lu26Lev5b6E5YiX6KGoXG4gICAgICovXG4gICAgYXN5bmMgcXVlcnlTY3JpcHRVc2VycyhwYXRoOiBzdHJpbmcpOiBQcm9taXNlPHN0cmluZ1tdPiB7XG4gICAgICAgIHJldHVybiBQYWNrZXJEcml2ZXIuZ2V0SW5zdGFuY2UoKS5xdWVyeVNjcmlwdFVzZXJzKHBhdGgpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOafpeivouaWh+S7tueahOS+nei1lu+8iOi/meS4quaWh+S7tuS9v+eUqOS6huWTquS6m+aWh+S7tu+8iVxuICAgICAqIEBwYXJhbSBwYXRoIOaWh+S7tui3r+W+hFxuICAgICAqIEByZXR1cm5zIOivpeaWh+S7tuS+nei1lueahOWFtuS7luaWh+S7tui3r+W+hOWIl+ihqFxuICAgICAqL1xuICAgIGFzeW5jIHF1ZXJ5U2NyaXB0RGVwZW5kZW5jaWVzKHBhdGg6IHN0cmluZyk6IFByb21pc2U8c3RyaW5nW10+IHtcbiAgICAgICAgcmV0dXJuIFBhY2tlckRyaXZlci5nZXRJbnN0YW5jZSgpLnF1ZXJ5U2NyaXB0RGVwcyhwYXRoKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDmn6Xor6LlhbHkuqvphY3nva5cbiAgICAgKiBAcmV0dXJucyDlhbHkuqvphY3nva7lr7nosaFcbiAgICAgKi9cbiAgICBhc3luYyBxdWVyeVNoYXJlZFNldHRpbmdzKCk6IFByb21pc2U8U2hhcmVkU2V0dGluZ3M+IHtcbiAgICAgICAgcmV0dXJuIFBhY2tlckRyaXZlci5nZXRJbnN0YW5jZSgpLnF1ZXJ5U2hhcmVkU2V0dGluZ3MoKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBAcGFyYW0gdHlwZSDlj5jmm7TnsbvlnotcbiAgICAgKiBAcGFyYW0gdXVpZCDotYTmupBVVUlEXG4gICAgICogQHBhcmFtIGFzc2V0SW5mbyDotYTmupDkv6Hmga9cbiAgICAgKiBAcGFyYW0gbWV0YSDlhYPmlbDmja5cbiAgICAgKi9cbiAgICBkaXNwYXRjaEFzc2V0Q2hhbmdlKGFzc2V0Q2hhbmdlOiBBc3NldENoYW5nZUluZm8pOiB2b2lkIHtcbiAgICAgICAgUGFja2VyRHJpdmVyLmdldEluc3RhbmNlKCkuZGlzcGF0Y2hBc3NldENoYW5nZXMoYXNzZXRDaGFuZ2UpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOiwg+eUqOaWuemcgOimgeaNleiOt+W8guW4uO+8jOaXoOW8guW4uOWImee8luivkeaIkOWKn1xuICAgICAqIOe8luivkeiEmuacrOaWh+S7tlxuICAgICAqIEBwYXJhbSBhc3NldENoYW5nZXMg6LWE5rqQ5Y+Y5pu05YiX6KGo77yM5aaC5p6c5pyq5o+Q5L6b77yM5YiZ57yW6K+R5LiK5LiA5qyh57yT5a2Y55qE6LWE5rqQ5Y+Y5pu05YiX6KGoXG4gICAgICovXG4gICAgYXN5bmMgY29tcGlsZVNjcmlwdHMoYXNzZXRDaGFuZ2VzPzogQXNzZXRDaGFuZ2VJbmZvW10pOiBQcm9taXNlPHZvaWQ+IHtcbiAgICAgICAgYXdhaXQgUGFja2VyRHJpdmVyLmdldEluc3RhbmNlKCkuYnVpbGQoYXNzZXRDaGFuZ2VzKTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiBcbiAgICAgKiBAcGFyYW0gZGVsYXkg5bu26L+f5pe26Ze077yM5Y2V5L2N5Li65q+r56eSLCDlkIzkuIDml7bpl7Tlj6rog73mnInkuIDkuKrlu7bov5/nvJbor5Hku7vliqHvvIzlpoLmnpzlrZjlnKjliJnov5Tlm57lt7LmnInnmoTku7vliqFJRFxuICAgICAqIEByZXR1cm5zIOW7tui/n+e8luivkeS7u+WKoeeahElE77yM5aaC5p6c5a2Y5Zyo5YiZ6L+U5Zue5bey5pyJ55qE5Lu75YqhSURcbiAgICAgKi9cbiAgICAgcG9zdENvbXBpbGVTY3JpcHRzKGRlbGF5OiBudW1iZXIpOiBzdHJpbmcge1xuICAgICAgICAvLyDlpoLmnpzlt7Lnu4/mnInlvoXmiafooYznmoTlu7bov5/ku7vliqHvvIzlj5bmtojlroNcbiAgICAgICAgaWYgKHRoaXMuX3BlbmRpbmdDb21waWxlVGltZXIpIHtcbiAgICAgICAgICAgIGNsZWFyVGltZW91dCh0aGlzLl9wZW5kaW5nQ29tcGlsZVRpbWVyKTtcbiAgICAgICAgfVxuICAgICAgICBcbiAgICAgICAgLy8g5aaC5p6c5bey5pyJ5Lu75YqhSUTvvIznu6fnu63kvb/nlKjlroPvvJvlkKbliJnnlJ/miJDmlrDnmoRcbiAgICAgICAgY29uc3QgdGFza0lkID0gdGhpcy5fcGVuZGluZ0NvbXBpbGVUYXNrSWQgfHwgdXVpZCgpO1xuICAgICAgICB0aGlzLl9wZW5kaW5nQ29tcGlsZVRhc2tJZCA9IHRhc2tJZDtcbiAgICAgICAgXG4gICAgICAgIC8vIOWIm+W7uuaWsOeahOW7tui/n+S7u+WKoVxuICAgICAgICB0aGlzLl9wZW5kaW5nQ29tcGlsZVRpbWVyID0gc2V0VGltZW91dChhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICBpZiAodGhpcy5pc0NvbXBpbGluZygpKSB7XG4gICAgICAgICAgICAgICAgdGhpcy5wb3N0Q29tcGlsZVNjcmlwdHMoZGVsYXkpO1xuICAgICAgICAgICAgICAgIHJldHVybiB0YXNrSWQ7XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIHRoaXMuX3BlbmRpbmdDb21waWxlVGltZXIgPSBudWxsO1xuICAgICAgICAgICAgY29uc3QgY3VycmVudFRhc2tJZCA9IHRoaXMuX3BlbmRpbmdDb21waWxlVGFza0lkO1xuICAgICAgICAgICAgdGhpcy5fcGVuZGluZ0NvbXBpbGVUYXNrSWQgPSBudWxsO1xuICAgICAgICAgICAgUGFja2VyRHJpdmVyLmdldEluc3RhbmNlKCkuYnVpbGQodW5kZWZpbmVkLCBjdXJyZW50VGFza0lkIHx8IHVuZGVmaW5lZCk7XG4gICAgICAgIH0sIGRlbGF5KTtcbiAgICAgICAgXG4gICAgICAgIHJldHVybiB0YXNrSWQ7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5qOA5p+l57yW6K+R5piv5ZCm5b+Z56KMXG4gICAgICogQHJldHVybnMg5piv5ZCm5q2j5Zyo57yW6K+RXG4gICAgICovXG4gICAgaXNDb21waWxpbmcoKTogYm9vbGVhbiB7XG4gICAgICAgIHJldHVybiBQYWNrZXJEcml2ZXIuZ2V0SW5zdGFuY2UoKS5idXN5KCk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog6I635Y+W5b2T5YmN5q2j5Zyo5omn6KGM55qE57yW6K+R5Lu75YqhSURcbiAgICAgKiBAcmV0dXJucyDku7vliqFJRO+8jOWmguaenOayoeacieato+WcqOaJp+ihjOeahOS7u+WKoeWImei/lOWbnm51bGxcbiAgICAgKi9cbiAgICBnZXRDdXJyZW50VGFza0lkKCk6IHN0cmluZyB8IG51bGwge1xuICAgICAgICByZXR1cm4gUGFja2VyRHJpdmVyLmdldEluc3RhbmNlKCkuZ2V0Q3VycmVudFRhc2tJZCgpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOajgOafpeebruagh+aYr+WQpuWwsee7qlxuICAgICAqIEBwYXJhbSB0YXJnZXROYW1lIOebruagh+WQjeensO+8jOWmgiAnZWRpdG9yJyDmiJYgJ3ByZXZpZXcnXG4gICAgICogQHJldHVybnMg5piv5ZCm5bCx57uqXG4gICAgICovXG4gICAgaXNUYXJnZXRSZWFkeSh0YXJnZXROYW1lOiBzdHJpbmcpOiBib29sZWFuIHtcbiAgICAgICAgcmV0dXJuIFBhY2tlckRyaXZlci5nZXRJbnN0YW5jZSgpLmlzUmVhZHkodGFyZ2V0TmFtZSkgPz8gZmFsc2U7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5Yqg6L296ISa5pys5bm25omn6KGMXG4gICAgICogQHBhcmFtIHNjcmlwdFV1aWRzIOiEmuacrFVVSUTliJfooahcbiAgICAgKiBAcGFyYW0gcGx1Z2luU2NyaXB0cyDmj5Lku7bohJrmnKzkv6Hmga/liJfooahcbiAgICAgKi9cbiAgICBhc3luYyBsb2FkU2NyaXB0KHNjcmlwdFV1aWRzOiBzdHJpbmdbXSwgcGx1Z2luU2NyaXB0czogSVBsdWdpblNjcmlwdEluZm9bXSA9IFtdKSB7XG4gICAgICAgIGlmICghc2NyaXB0VXVpZHMubGVuZ3RoKSB7XG4gICAgICAgICAgICBjb25zb2xlLmRlYnVnKCdObyBzY3JpcHQgbmVlZCByZWxvYWQuJyk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cbiAgICAgICAgY29uc29sZS5kZWJ1ZygncmVsb2FkIGFsbCBzY3JpcHRzLicpO1xuICAgICAgICAvLyBUT0RPIOmcgOimgeaUr+aMgeaMieWFpeWPguaMiemcgOWKoOi9veiEmuacrFxuICAgICAgICBhd2FpdCBnbG9iYWxFbnYucmVjb3JkKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgIGlmICghZXhlY3V0b3IpIHtcbiAgICAgICAgICAgICAgICBjb25zb2xlLmxvZyhgY3JlYXRpbmcgZXhlY3V0b3IgLi4uYCk7XG4gICAgICAgICAgICAgICAgY29uc3QgcGFja2VyRHJpdmVyID0gUGFja2VyRHJpdmVyLmdldEluc3RhbmNlKCk7XG4gICAgICAgICAgICAgICAgY29uc3Qgc2VyaWFsaXplZFBhY2tMb2FkZXJDb250ZXh0ID0gcGFja2VyRHJpdmVyLmdldFF1aWNrUGFja0xvYWRlckNvbnRleHQoJ2VkaXRvcicpIS5zZXJpYWxpemUoKTtcbiAgICAgICAgICAgICAgICBjb25zdCBxdWlja1BhY2tMb2FkZXJDb250ZXh0ID0gUXVpY2tQYWNrTG9hZGVyQ29udGV4dC5kZXNlcmlhbGl6ZShzZXJpYWxpemVkUGFja0xvYWRlckNvbnRleHQpO1xuICAgICAgICAgICAgICAgIGNvbnN0IHsgbG9hZER5bmFtaWMgfSA9IGF3YWl0IGltcG9ydCgnY2MvcHJlbG9hZCcpO1xuXG4gICAgICAgICAgICAgICAgY29uc3QgY2NlTW9kdWxlTWFwID0gUGFja2VyRHJpdmVyLnF1ZXJ5Q0NFTW9kdWxlTWFwKCk7XG4gICAgICAgICAgICAgICAgZXhlY3V0b3IgPSBhd2FpdCBFeGVjdXRvci5jcmVhdGUoe1xuICAgICAgICAgICAgICAgICAgICAvLyBAdHMtaWdub3JlXG4gICAgICAgICAgICAgICAgICAgIGltcG9ydEVuZ2luZU1vZDogYXN5bmMgKGlkKSA9PiB7XG4gICAgICAgICAgICAgICAgICAgICAgICByZXR1cm4gYXdhaXQgbG9hZER5bmFtaWMoaWQpIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+O1xuICAgICAgICAgICAgICAgICAgICB9LFxuICAgICAgICAgICAgICAgICAgICBxdWlja1BhY2tMb2FkZXJDb250ZXh0LFxuICAgICAgICAgICAgICAgICAgICBjY2VNb2R1bGVNYXAsXG4gICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgICAgLy8gZXNsaW50LWRpc2FibGUtbmV4dC1saW5lIG5vLXVuZGVmXG4gICAgICAgICAgICAgICAgZ2xvYmFsVGhpcy5zZWxmID0gd2luZG93O1xuICAgICAgICAgICAgICAgIGV4ZWN1dG9yLmFkZFBvbHlmaWxsRmlsZShyZXF1aXJlLnJlc29sdmUoJ0Bjb2Nvcy9idWlsZC1wb2x5ZmlsbHMvcHJlYnVpbHQvZWRpdG9yL2J1bmRsZScpKTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgaWYgKCFleGVjdXRvcikge1xuICAgICAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ0ZhaWxlZCB0byBpbml0IGV4ZWN1dG9yJyk7XG4gICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgZXhlY3V0b3Iuc2V0UGx1Z2luU2NyaXB0cyhwbHVnaW5TY3JpcHRzKTtcbiAgICAgICAgICAgIGF3YWl0IGV4ZWN1dG9yLnJlbG9hZCgpO1xuICAgICAgICB9KTtcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDmn6Xor6JDQ0XmqKHlnZfmmKDlsIRcbiAgICAgKiBAcmV0dXJucyBDQ0XmqKHlnZfmmKDlsITlr7nosaFcbiAgICAgKi9cbiAgICBxdWVyeUNDRU1vZHVsZU1hcCgpOiBDQ0VNb2R1bGVNYXAge1xuICAgICAgICByZXR1cm4gUGFja2VyRHJpdmVyLnF1ZXJ5Q0NFTW9kdWxlTWFwKCk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog6I635Y+W5oyH5a6a55uu5qCH55qETG9hZGVy5LiK5LiL5paHXG4gICAgICogQHBhcmFtIHRhcmdldE5hbWUg55uu5qCH5ZCN56ewXG4gICAgICogQHJldHVybnMg5bqP5YiX5YyW5ZCO55qETG9hZGVy5LiK5LiL5paHXG4gICAgICovXG4gICAgZ2V0UGFja2VyRHJpdmVyTG9hZGVyQ29udGV4dCh0YXJnZXROYW1lOiBzdHJpbmcpIHtcbiAgICAgICAgcmV0dXJuIFBhY2tlckRyaXZlci5nZXRJbnN0YW5jZSgpLmdldFF1aWNrUGFja0xvYWRlckNvbnRleHQodGFyZ2V0TmFtZSk/LnNlcmlhbGl6ZSgpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOa4hemZpOe8k+WtmOW5tumHjeaWsOe8luivkVxuICAgICAqL1xuICAgIGFzeW5jIGNsZWFyQ2FjaGVBbmRSZWJ1aWxkKCk6IFByb21pc2U8dm9pZD4ge1xuICAgICAgICBhd2FpdCBQYWNrZXJEcml2ZXIuZ2V0SW5zdGFuY2UoKS5jbGVhckNhY2hlKCk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5pu05paw5pWw5o2u5bqT5L+h5oGvXG4gICAgICogQHBhcmFtIGRiSW5mb3Mg5pWw5o2u5bqT5L+h5oGv5YiX6KGoXG4gICAgICovXG4gICAgYXN5bmMgdXBkYXRlRGF0YWJhc2VzKGRiSW5mbzogREJJbmZvLCBkYkNoYW5nZVR5cGU6IERCQ2hhbmdlVHlwZSk6IFByb21pc2U8dm9pZD4ge1xuICAgICAgICBhd2FpdCBQYWNrZXJEcml2ZXIuZ2V0SW5zdGFuY2UoKS51cGRhdGVEYkluZm9zKGRiSW5mbywgZGJDaGFuZ2VUeXBlKTtcbiAgICB9XG5cbn1cblxuZXhwb3J0IGRlZmF1bHQgbmV3IFNjcmlwdE1hbmFnZXIoKTtcblxuLy8g5a+85Ye657G75Z6L5L6b5aSW6YOo5L2/55SoXG5leHBvcnQgeyBBc3NldENoYW5nZUluZm8sIEFzc2V0Q2hhbmdlVHlwZSB9IGZyb20gJy4vcGFja2VyLWRyaXZlci9hc3NldC1kYi1pbnRlcm9wJztcbmV4cG9ydCB0eXBlIHsgU2hhcmVkU2V0dGluZ3MsIElQbHVnaW5TY3JpcHRJbmZvIH0gZnJvbSAnLi9pbnRlcmZhY2UnO1xuZXhwb3J0IHR5cGUgeyBDQ0VNb2R1bGVNYXAgfSBmcm9tICcuLi9lbmdpbmUvQHR5cGVzL2NvbmZpZyc7XG5leHBvcnQgdHlwZSB7IEV2ZW50VHlwZSB9IGZyb20gJy4vZXZlbnQtZW1pdHRlcic7XG5leHBvcnQgdHlwZSB7IFR5cGVTY3JpcHRBc3NldEluZm9DYWNoZSB9IGZyb20gJy4vc2hhcmVkL2NhY2hlJztcbiJdfQ==