"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.startServer = startServer;
exports.startServerLite = startServerLite;
exports.openProject = openProject;
exports.getCurrentProject = getCurrentProject;
const api_1 = require("../api");
const server_1 = require("../server");
const mcp_middleware_1 = require("./mcp.middleware");
const server_2 = require("../server/server");
const chalk_1 = __importDefault(require("chalk"));

// 全局状态
let _cocosAPI = null;
let _currentProject = null;
let _isProjectLoaded = false;

/**
 * 获取当前项目路径
 */
function getCurrentProject() {
    return _currentProject;
}

/**
 * 检查项目是否已加载
 */
function isProjectLoaded() {
    return _isProjectLoaded;
}

/**
 * 动态打开/切换项目
 */
async function openProject(folder) {
    if (!folder) {
        throw new Error('Project folder is required');
    }
    
    const fs = require('fs');
    const path = require('path');
    
    // 验证是否是有效的 Cocos 项目
    const hasAssets = fs.existsSync(path.join(folder, 'assets'));
    const hasSettings = fs.existsSync(path.join(folder, 'settings'));
    const hasPackageJson = fs.existsSync(path.join(folder, 'package.json'));
    
    if (!hasAssets || !hasPackageJson) {
        throw new Error(`Invalid Cocos Creator project: ${folder}. Missing assets/ or package.json`);
    }
    
    console.log(chalk_1.default.yellow(`Opening project: ${folder}`));
    
    if (!_cocosAPI) {
        _cocosAPI = await api_1.CocosAPI.create();
    }
    
    // 如果已有项目，需要先关闭（这里简化处理，实际可能需要更复杂的清理逻辑）
    if (_isProjectLoaded && _currentProject !== folder) {
        console.log(chalk_1.default.yellow(`Switching from project: ${_currentProject}`));
    }
    
    await _cocosAPI.startup(folder);
    _currentProject = folder;
    _isProjectLoaded = true;
    
    console.log(chalk_1.default.green(`✓ Project opened: ${folder}`));
    return { success: true, project: folder };
}

/**
 * 完整启动（需要项目路径）- 保持向后兼容
 */
async function startServer(folder, port) {
    const cocosAPI = await api_1.CocosAPI.create();
    await cocosAPI.startup(folder, port);
    _cocosAPI = cocosAPI;
    _currentProject = folder;
    _isProjectLoaded = true;
    
    const middleware = new mcp_middleware_1.McpMiddleware();
    (0, server_1.register)('mcp', middleware.getMiddlewareContribution());
    const mcpUrl = `${server_2.serverService.url}/mcp`;
    console.log(chalk_1.default.green('✓ MCP Server started successfully!'));
    console.log(`${chalk_1.default.blueBright(`Server is running on: `)}${chalk_1.default.underline.cyan(`${mcpUrl}`)}`);
    console.log(chalk_1.default.yellow('Press Ctrl+C to stop the server'));
}

/**
 * 轻量启动（不需要项目路径，仅启动 HTTP 服务器和 MCP）
 * 会加载 API 类以注册工具，但不初始化项目
 */
async function startServerLite(port) {
    console.log(chalk_1.default.yellow('Starting MCP Server in lite mode (no project)...'));
    
    // 创建 CocosAPI 实例以加载所有 API 类和注册工具
    // 但不调用 startup，所以不会初始化项目
    _cocosAPI = await api_1.CocosAPI.create();
    
    // 启动 HTTP 服务器
    await server_2.serverService.start(port || 9527);
    
    // 注册 MCP 中间件
    const middleware = new mcp_middleware_1.McpMiddleware();
    (0, server_1.register)('mcp', middleware.getMiddlewareContribution());
    
    const mcpUrl = `${server_2.serverService.url}/mcp`;
    console.log(chalk_1.default.green('✓ MCP Server started in lite mode!'));
    console.log(`${chalk_1.default.blueBright(`Server is running on: `)}${chalk_1.default.underline.cyan(`${mcpUrl}`)}`);
    console.log(chalk_1.default.yellow('Note: No project loaded. Use project-open tool to load a project.'));
    console.log(chalk_1.default.yellow('Press Ctrl+C to stop the server'));
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic3RhcnQtc2VydmVyLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc3JjL21jcC9zdGFydC1zZXJ2ZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7QUFNQSxrQ0FTQztBQWZELGdDQUFrQztBQUNsQyxzQ0FBcUM7QUFDckMscURBQWlEO0FBQ2pELDZDQUFpRDtBQUNqRCxrREFBMEI7QUFFbkIsS0FBSyxVQUFVLFdBQVcsQ0FBQyxNQUFjLEVBQUUsSUFBYTtJQUMzRCxNQUFNLFFBQVEsR0FBRyxNQUFNLGNBQVEsQ0FBQyxNQUFNLEVBQUUsQ0FBQztJQUN6QyxNQUFNLFFBQVEsQ0FBQyxPQUFPLENBQUMsTUFBTSxFQUFFLElBQUksQ0FBQyxDQUFDO0lBQ3JDLE1BQU0sVUFBVSxHQUFHLElBQUksOEJBQWEsRUFBRSxDQUFDO0lBQ3ZDLElBQUEsaUJBQVEsRUFBQyxLQUFLLEVBQUUsVUFBVSxDQUFDLHlCQUF5QixFQUFFLENBQUMsQ0FBQztJQUN4RCxNQUFNLE1BQU0sR0FBRyxHQUFHLHNCQUFhLENBQUMsR0FBRyxNQUFNLENBQUM7SUFDMUMsT0FBTyxDQUFDLEdBQUcsQ0FBQyxlQUFLLENBQUMsS0FBSyxDQUFDLG9DQUFvQyxDQUFDLENBQUMsQ0FBQztJQUMvRCxPQUFPLENBQUMsR0FBRyxDQUFDLEdBQUcsZUFBSyxDQUFDLFVBQVUsQ0FBQyx3QkFBd0IsQ0FBQyxHQUFHLGVBQUssQ0FBQyxTQUFTLENBQUMsSUFBSSxDQUFDLEdBQUcsTUFBTSxFQUFFLENBQUMsRUFBRSxDQUFDLENBQUM7SUFDakcsT0FBTyxDQUFDLEdBQUcsQ0FBQyxlQUFLLENBQUMsTUFBTSxDQUFDLGlDQUFpQyxDQUFDLENBQUMsQ0FBQztBQUNqRSxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgQ29jb3NBUEkgfSBmcm9tICcuLi9hcGknO1xuaW1wb3J0IHsgcmVnaXN0ZXIgfSBmcm9tICcuLi9zZXJ2ZXInO1xuaW1wb3J0IHsgTWNwTWlkZGxld2FyZSB9IGZyb20gJy4vbWNwLm1pZGRsZXdhcmUnO1xuaW1wb3J0IHsgc2VydmVyU2VydmljZSB9IGZyb20gJy4uL3NlcnZlci9zZXJ2ZXInO1xuaW1wb3J0IGNoYWxrIGZyb20gJ2NoYWxrJztcblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHN0YXJ0U2VydmVyKGZvbGRlcjogc3RyaW5nLCBwb3J0PzogbnVtYmVyKSB7XG4gICAgY29uc3QgY29jb3NBUEkgPSBhd2FpdCBDb2Nvc0FQSS5jcmVhdGUoKTtcbiAgICBhd2FpdCBjb2Nvc0FQSS5zdGFydHVwKGZvbGRlciwgcG9ydCk7XG4gICAgY29uc3QgbWlkZGxld2FyZSA9IG5ldyBNY3BNaWRkbGV3YXJlKCk7XG4gICAgcmVnaXN0ZXIoJ21jcCcsIG1pZGRsZXdhcmUuZ2V0TWlkZGxld2FyZUNvbnRyaWJ1dGlvbigpKTtcbiAgICBjb25zdCBtY3BVcmwgPSBgJHtzZXJ2ZXJTZXJ2aWNlLnVybH0vbWNwYDtcbiAgICBjb25zb2xlLmxvZyhjaGFsay5ncmVlbign4pyTIE1DUCBTZXJ2ZXIgc3RhcnRlZCBzdWNjZXNzZnVsbHkhJykpO1xuICAgIGNvbnNvbGUubG9nKGAke2NoYWxrLmJsdWVCcmlnaHQoYFNlcnZlciBpcyBydW5uaW5nIG9uOiBgKX0ke2NoYWxrLnVuZGVybGluZS5jeWFuKGAke21jcFVybH1gKX1gKTtcbiAgICBjb25zb2xlLmxvZyhjaGFsay55ZWxsb3coJ1ByZXNzIEN0cmwrQyB0byBzdG9wIHRoZSBzZXJ2ZXInKSk7XG59XG4iXX0=