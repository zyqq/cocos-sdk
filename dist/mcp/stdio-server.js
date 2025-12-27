"use strict";
/**
 * MCP Server stdio 模式入口
 * 用于 MCP 客户端通过 stdio 连接
 * 支持无项目模式启动，智能识别项目路径
 */

// Polyfill WebSocket for Node.js environment
const WebSocket = require('ws');
global.WebSocket = WebSocket;

const { startServer, startServerLite } = require('./start-server');
const fs = require('fs');
const path = require('path');

/**
 * 检查目录是否是 Cocos Creator 项目
 */
function isCocosProject(dir) {
    try {
        const hasAssets = fs.existsSync(path.join(dir, 'assets'));
        const hasProjectJson = fs.existsSync(path.join(dir, 'project.json'));
        const hasSettings = fs.existsSync(path.join(dir, 'settings'));
        const hasPackageJson = fs.existsSync(path.join(dir, 'package.json'));
        
        // Cocos Creator 3.x: 有 assets + settings + package.json
        // Cocos Creator 2.x: 有 assets + project.json
        return hasAssets && hasPackageJson && (hasProjectJson || hasSettings);
    } catch {
        return false;
    }
}

/**
 * 在目录中搜索 Cocos 项目（只搜索一层）
 */
function searchInDirectory(dir) {
    try {
        if (!fs.existsSync(dir)) return null;
        
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            if (entry.isDirectory()) {
                const fullPath = path.join(dir, entry.name);
                if (isCocosProject(fullPath)) {
                    return fullPath;
                }
            }
        }
    } catch {
        // 忽略权限错误等
    }
    return null;
}

/**
 * 自动查找 Cocos Creator 项目路径
 * 优先级：命令行参数 > 当前目录 > 用户目录下的常见位置
 * 如果找不到，返回 null（进入无项目模式）
 */
function findCocosProject() {
    // 1. 命令行参数
    if (process.argv[2] && process.argv[2] !== '--lite') {
        if (fs.existsSync(process.argv[2]) && isCocosProject(process.argv[2])) {
            return process.argv[2];
        }
        console.warn(`Warning: Specified path is not a valid Cocos project: ${process.argv[2]}`);
    }

    // 2. 检查当前目录是否是 Cocos 项目
    const cwd = process.cwd();
    if (isCocosProject(cwd)) {
        return cwd;
    }

    // 3. 搜索常见位置
    const homeDir = require('os').homedir();
    const searchPaths = [
        path.join(homeDir, 'CocosCreator'),
        path.join(homeDir, 'Documents', 'CocosCreator'),
        path.join(homeDir, 'Desktop'),
        path.join(homeDir, 'Projects'),
        path.join(homeDir, 'workspace'),
    ];

    for (const searchPath of searchPaths) {
        const found = searchInDirectory(searchPath);
        if (found) return found;
    }

    // 4. 找不到项目，返回 null
    return null;
}

// 解析命令行参数
const liteMode = process.argv.includes('--lite');
const portArg = process.argv.find(arg => arg.startsWith('--port='));
const port = portArg ? parseInt(portArg.split('=')[1]) : 9527;

async function main() {
    if (liteMode) {
        // 强制无项目模式
        console.log('Starting in lite mode (no project)...');
        await startServerLite(port);
    } else {
        // 尝试自动查找项目
        const projectFolder = findCocosProject();
        
        if (projectFolder) {
            console.log(`Found Cocos Project: ${projectFolder}`);
            await startServer(projectFolder, port);
        } else {
            // 找不到项目，进入无项目模式
            console.log('No Cocos Creator project found. Starting in lite mode...');
            console.log('You can use the "open-project" tool to load a project later.');
            await startServerLite(port);
        }
    }
}

main().catch(err => {
    console.error('Failed to start MCP server:', err);
    process.exit(1);
});
