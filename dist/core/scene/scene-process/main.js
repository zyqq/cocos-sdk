"use strict";
// Polyfill WebSocket for Node.js environment (scene process)
const WebSocket = require('ws');
global.WebSocket = WebSocket;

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
const common_1 = require("../common");
const rpc_1 = require("./rpc");
const utils_1 = require("./utils");
const engine_1 = require("../../engine");
const path_1 = require("path");
const service_manager_1 = require("./service/service-manager");
async function startup() {
    // 监听进程退出事件
    process.on('message', (msg) => {
        if (msg === 'scene-process:exit') {
            rpc_1.Rpc.dispose();
            process.disconnect?.(); // 关闭 IPC
            process.exit(0); // 退出进程
        }
    });
    console.log(`[Scene] startup worker pid: ${process.pid}`);
    console.log(`[Scene] parse args ${process.argv}`);
    const { enginePath, projectPath, serverURL } = (0, utils_1.parseCommandLineArgs)(process.argv);
    if (!enginePath || !projectPath) {
        throw new Error('enginePath or projectPath is not set');
    }
    // 初始化 service-manager
    service_manager_1.serviceManager.initialize();
    await engine_1.Engine.init(enginePath);
    // 这里 importBase 与 nativeBase 用服务器是为了让服务器转换资源真实存放的路径
    await engine_1.Engine.initEngine({
        serverURL: serverURL,
        importBase: serverURL ?? (0, path_1.join)(projectPath, 'library'),
        nativeBase: serverURL ?? (0, path_1.join)(projectPath, 'library'),
        writablePath: (0, path_1.join)(projectPath, 'temp'),
    }, async () => {
        // 导入 service，处理装饰器，捕获开发的 api
        await Promise.resolve().then(() => __importStar(require('./service')));
        console.log('[Scene] import service');
        await rpc_1.Rpc.startup();
        console.log('[Scene] startup Rpc');
        const { Service } = await Promise.resolve().then(() => __importStar(require('./service/core/decorator')));
        globalThis.cce = {
            Script: Service.Script
        };
    }, async () => {
        await cc.game.run();
        // 初始化 engine 服务
        const { Service } = await Promise.resolve().then(() => __importStar(require('./service/core/decorator')));
        await Service.Engine.init();
    });
    console.log('[Scene] initEngine success');
    // 发送消息给父进程
    process.send?.(common_1.SceneReadyChannel);
    console.log(`[Scene] startup worker success, cocos version: ${cc.ENGINE_VERSION}`);
}
void startup();
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibWFpbi5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9jb3JlL3NjZW5lL3NjZW5lLXByb2Nlc3MvbWFpbi50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUFBLHNDQUE4QztBQUM5QywrQkFBNEI7QUFDNUIsbUNBQStDO0FBQy9DLHlDQUFzQztBQUN0QywrQkFBNEI7QUFDNUIsK0RBQTJEO0FBRTNELEtBQUssVUFBVSxPQUFPO0lBQ2xCLFdBQVc7SUFDWCxPQUFPLENBQUMsRUFBRSxDQUFDLFNBQVMsRUFBRSxDQUFDLEdBQUcsRUFBRSxFQUFFO1FBQzFCLElBQUksR0FBRyxLQUFLLG9CQUFvQixFQUFFLENBQUM7WUFDL0IsU0FBRyxDQUFDLE9BQU8sRUFBRSxDQUFDO1lBQ2QsT0FBTyxDQUFDLFVBQVUsRUFBRSxFQUFFLENBQUMsQ0FBQyxTQUFTO1lBQ2pDLE9BQU8sQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQSxPQUFPO1FBQzNCLENBQUM7SUFDTCxDQUFDLENBQUMsQ0FBQztJQUVILE9BQU8sQ0FBQyxHQUFHLENBQUMsK0JBQStCLE9BQU8sQ0FBQyxHQUFHLEVBQUUsQ0FBQyxDQUFDO0lBRTFELE9BQU8sQ0FBQyxHQUFHLENBQUMsc0JBQXNCLE9BQU8sQ0FBQyxJQUFJLEVBQUUsQ0FBQyxDQUFDO0lBQ2xELE1BQU0sRUFBRSxVQUFVLEVBQUUsV0FBVyxFQUFFLFNBQVMsRUFBRSxHQUFHLElBQUEsNEJBQW9CLEVBQUMsT0FBTyxDQUFDLElBQUksQ0FBQyxDQUFDO0lBQ2xGLElBQUksQ0FBQyxVQUFVLElBQUksQ0FBQyxXQUFXLEVBQUUsQ0FBQztRQUM5QixNQUFNLElBQUksS0FBSyxDQUFDLHNDQUFzQyxDQUFDLENBQUM7SUFDNUQsQ0FBQztJQUVELHNCQUFzQjtJQUN0QixnQ0FBYyxDQUFDLFVBQVUsRUFBRSxDQUFDO0lBRTVCLE1BQU0sZUFBTSxDQUFDLElBQUksQ0FBQyxVQUFVLENBQUMsQ0FBQztJQUM5QixvREFBb0Q7SUFDcEQsTUFBTSxlQUFNLENBQUMsVUFBVSxDQUFDO1FBQ3BCLFNBQVMsRUFBRSxTQUFTO1FBQ3BCLFVBQVUsRUFBRSxTQUFTLElBQUksSUFBQSxXQUFJLEVBQUMsV0FBVyxFQUFFLFNBQVMsQ0FBQztRQUNyRCxVQUFVLEVBQUUsU0FBUyxJQUFJLElBQUEsV0FBSSxFQUFDLFdBQVcsRUFBRSxTQUFTLENBQUM7UUFDckQsWUFBWSxFQUFFLElBQUEsV0FBSSxFQUFDLFdBQVcsRUFBRSxNQUFNLENBQUM7S0FDMUMsRUFBRSxLQUFLLElBQUksRUFBRTtRQUNWLDZCQUE2QjtRQUM3Qix3REFBYSxXQUFXLEdBQUMsQ0FBQztRQUMxQixPQUFPLENBQUMsR0FBRyxDQUFDLHdCQUF3QixDQUFDLENBQUM7UUFDdEMsTUFBTSxTQUFHLENBQUMsT0FBTyxFQUFFLENBQUM7UUFDcEIsT0FBTyxDQUFDLEdBQUcsQ0FBQyxxQkFBcUIsQ0FBQyxDQUFDO1FBRW5DLE1BQU0sRUFBRSxPQUFPLEVBQUUsR0FBRyx3REFBYSwwQkFBMEIsR0FBQyxDQUFDO1FBQzVELFVBQVUsQ0FBQyxHQUFXLEdBQUc7WUFDdEIsTUFBTSxFQUFFLE9BQU8sQ0FBQyxNQUFNO1NBQ3pCLENBQUM7SUFDTixDQUFDLEVBQUUsS0FBSyxJQUFJLEVBQUU7UUFDVixNQUFNLEVBQUUsQ0FBQyxJQUFJLENBQUMsR0FBRyxFQUFFLENBQUM7UUFDcEIsZ0JBQWdCO1FBQ2hCLE1BQU0sRUFBRSxPQUFPLEVBQUUsR0FBRyx3REFBYSwwQkFBMEIsR0FBQyxDQUFDO1FBQzdELE1BQU0sT0FBTyxDQUFDLE1BQU0sQ0FBQyxJQUFJLEVBQUUsQ0FBQztJQUNoQyxDQUFDLENBQUMsQ0FBQztJQUVILE9BQU8sQ0FBQyxHQUFHLENBQUMsNEJBQTRCLENBQUMsQ0FBQztJQUUxQyxXQUFXO0lBQ1gsT0FBTyxDQUFDLElBQUksRUFBRSxDQUFDLDBCQUFpQixDQUFDLENBQUM7SUFDbEMsT0FBTyxDQUFDLEdBQUcsQ0FBQyxrREFBa0QsRUFBRSxDQUFDLGNBQWMsRUFBRSxDQUFDLENBQUM7QUFDdkYsQ0FBQztBQUVELEtBQUssT0FBTyxFQUFFLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyBTY2VuZVJlYWR5Q2hhbm5lbCB9IGZyb20gJy4uL2NvbW1vbic7XG5pbXBvcnQgeyBScGMgfSBmcm9tICcuL3JwYyc7XG5pbXBvcnQgeyBwYXJzZUNvbW1hbmRMaW5lQXJncyB9IGZyb20gJy4vdXRpbHMnO1xuaW1wb3J0IHsgRW5naW5lIH0gZnJvbSAnLi4vLi4vZW5naW5lJztcbmltcG9ydCB7IGpvaW4gfSBmcm9tICdwYXRoJztcbmltcG9ydCB7IHNlcnZpY2VNYW5hZ2VyIH0gZnJvbSAnLi9zZXJ2aWNlL3NlcnZpY2UtbWFuYWdlcic7XG5cbmFzeW5jIGZ1bmN0aW9uIHN0YXJ0dXAoKSB7XG4gICAgLy8g55uR5ZCs6L+b56iL6YCA5Ye65LqL5Lu2XG4gICAgcHJvY2Vzcy5vbignbWVzc2FnZScsIChtc2cpID0+IHtcbiAgICAgICAgaWYgKG1zZyA9PT0gJ3NjZW5lLXByb2Nlc3M6ZXhpdCcpIHtcbiAgICAgICAgICAgIFJwYy5kaXNwb3NlKCk7XG4gICAgICAgICAgICBwcm9jZXNzLmRpc2Nvbm5lY3Q/LigpOyAvLyDlhbPpl60gSVBDXG4gICAgICAgICAgICBwcm9jZXNzLmV4aXQoMCk7Ly8g6YCA5Ye66L+b56iLXG4gICAgICAgIH1cbiAgICB9KTtcblxuICAgIGNvbnNvbGUubG9nKGBbU2NlbmVdIHN0YXJ0dXAgd29ya2VyIHBpZDogJHtwcm9jZXNzLnBpZH1gKTtcblxuICAgIGNvbnNvbGUubG9nKGBbU2NlbmVdIHBhcnNlIGFyZ3MgJHtwcm9jZXNzLmFyZ3Z9YCk7XG4gICAgY29uc3QgeyBlbmdpbmVQYXRoLCBwcm9qZWN0UGF0aCwgc2VydmVyVVJMIH0gPSBwYXJzZUNvbW1hbmRMaW5lQXJncyhwcm9jZXNzLmFyZ3YpO1xuICAgIGlmICghZW5naW5lUGF0aCB8fCAhcHJvamVjdFBhdGgpIHtcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKCdlbmdpbmVQYXRoIG9yIHByb2plY3RQYXRoIGlzIG5vdCBzZXQnKTtcbiAgICB9XG5cbiAgICAvLyDliJ3lp4vljJYgc2VydmljZS1tYW5hZ2VyXG4gICAgc2VydmljZU1hbmFnZXIuaW5pdGlhbGl6ZSgpO1xuXG4gICAgYXdhaXQgRW5naW5lLmluaXQoZW5naW5lUGF0aCk7XG4gICAgLy8g6L+Z6YeMIGltcG9ydEJhc2Ug5LiOIG5hdGl2ZUJhc2Ug55So5pyN5Yqh5Zmo5piv5Li65LqG6K6p5pyN5Yqh5Zmo6L2s5o2i6LWE5rqQ55yf5a6e5a2Y5pS+55qE6Lev5b6EXG4gICAgYXdhaXQgRW5naW5lLmluaXRFbmdpbmUoe1xuICAgICAgICBzZXJ2ZXJVUkw6IHNlcnZlclVSTCxcbiAgICAgICAgaW1wb3J0QmFzZTogc2VydmVyVVJMID8/IGpvaW4ocHJvamVjdFBhdGgsICdsaWJyYXJ5JyksXG4gICAgICAgIG5hdGl2ZUJhc2U6IHNlcnZlclVSTCA/PyBqb2luKHByb2plY3RQYXRoLCAnbGlicmFyeScpLFxuICAgICAgICB3cml0YWJsZVBhdGg6IGpvaW4ocHJvamVjdFBhdGgsICd0ZW1wJyksXG4gICAgfSwgYXN5bmMgKCkgPT4ge1xuICAgICAgICAvLyDlr7zlhaUgc2VydmljZe+8jOWkhOeQhuijhemlsOWZqO+8jOaNleiOt+W8gOWPkeeahCBhcGlcbiAgICAgICAgYXdhaXQgaW1wb3J0KCcuL3NlcnZpY2UnKTtcbiAgICAgICAgY29uc29sZS5sb2coJ1tTY2VuZV0gaW1wb3J0IHNlcnZpY2UnKTtcbiAgICAgICAgYXdhaXQgUnBjLnN0YXJ0dXAoKTtcbiAgICAgICAgY29uc29sZS5sb2coJ1tTY2VuZV0gc3RhcnR1cCBScGMnKTtcblxuICAgICAgICBjb25zdCB7IFNlcnZpY2UgfSA9IGF3YWl0IGltcG9ydCgnLi9zZXJ2aWNlL2NvcmUvZGVjb3JhdG9yJyk7XG4gICAgICAgIChnbG9iYWxUaGlzLmNjZSBhcyBhbnkpID0ge1xuICAgICAgICAgICAgU2NyaXB0OiBTZXJ2aWNlLlNjcmlwdFxuICAgICAgICB9O1xuICAgIH0sIGFzeW5jICgpID0+IHtcbiAgICAgICAgYXdhaXQgY2MuZ2FtZS5ydW4oKTtcbiAgICAgICAgLy8g5Yid5aeL5YyWIGVuZ2luZSDmnI3liqFcbiAgICAgICAgY29uc3QgeyBTZXJ2aWNlIH0gPSBhd2FpdCBpbXBvcnQoJy4vc2VydmljZS9jb3JlL2RlY29yYXRvcicpO1xuICAgICAgICBhd2FpdCBTZXJ2aWNlLkVuZ2luZS5pbml0KCk7XG4gICAgfSk7XG5cbiAgICBjb25zb2xlLmxvZygnW1NjZW5lXSBpbml0RW5naW5lIHN1Y2Nlc3MnKTtcblxuICAgIC8vIOWPkemAgea2iOaBr+e7meeItui/m+eoi1xuICAgIHByb2Nlc3Muc2VuZD8uKFNjZW5lUmVhZHlDaGFubmVsKTtcbiAgICBjb25zb2xlLmxvZyhgW1NjZW5lXSBzdGFydHVwIHdvcmtlciBzdWNjZXNzLCBjb2NvcyB2ZXJzaW9uOiAke2NjLkVOR0lORV9WRVJTSU9OfWApO1xufVxuXG52b2lkIHN0YXJ0dXAoKTtcbiJdfQ==