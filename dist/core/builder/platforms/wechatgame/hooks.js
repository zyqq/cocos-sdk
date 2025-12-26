'use strict';
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.throwError = void 0;
exports.onAfterInit = onAfterInit;
exports.onAfterBundleInit = onAfterBundleInit;
exports.onBeforeCompressSettings = onBeforeCompressSettings;
exports.onBeforeCopyBuildTemplate = onBeforeCopyBuildTemplate;
exports.onAfterBuild = onAfterBuild;
const ejs_1 = __importDefault(require("ejs"));
const fs_extra_1 = require("fs-extra");
const path_1 = require("path");
const global_1 = require("../../../../global");
exports.throwError = true;

async function onAfterInit(options, result, cache) {
    // 设置构建参数
    options.buildEngineParam.split = false;
    options.buildEngineParam.assetURLFormat = 'runtime-resolved';
    // 微信小游戏使用 commonjs 模块系统
    options.buildEngineParam.moduleFormat = 'commonjs';
}

function onAfterBundleInit(options) {
    // 设置脚本构建参数为小游戏预设
    options.buildScriptParam.system = { preset: 'commonjs' };
    // 设置平台标记
    options.buildScriptParam.flags['MINIGAME'] = true;
    options.buildScriptParam.flags['WECHAT'] = true;
}

/**
 * 设置屏幕方向等配置
 */
async function onBeforeCompressSettings(options, result, cache) {
    if (!result.paths.dir) {
        return;
    }
    const packageOptions = options.packages['wechatgame'];
    result.settings.screen.orientation = packageOptions.orientation;
}

async function onBeforeCopyBuildTemplate(options, result) {
    // 使用 static/build-templates/wechatgame 目录
    const staticDir = (0, path_1.join)(global_1.GlobalPaths.staticDir, 'build-templates/wechatgame');
    const packageOptions = options.packages['wechatgame'];
    const destDir = result.paths.dir;

    // 拷贝 web-adapter.js 和 engine-adapter.js
    const adapterDir = (0, path_1.join)(global_1.GlobalPaths.enginePath, 'bin/adapter/minigame/wechat');
    const webAdapterSrc = (0, path_1.join)(adapterDir, 'web-adapter.js');
    const engineAdapterSrc = (0, path_1.join)(adapterDir, 'engine-adapter.js');
    
    if ((0, fs_extra_1.existsSync)(webAdapterSrc)) {
        (0, fs_extra_1.copyFileSync)(webAdapterSrc, (0, path_1.join)(destDir, 'web-adapter.js'));
    }
    if ((0, fs_extra_1.existsSync)(engineAdapterSrc)) {
        (0, fs_extra_1.copyFileSync)(engineAdapterSrc, (0, path_1.join)(destDir, 'engine-adapter.js'));
    }

    // 生成 game.js
    const gameEjsTemplate = this.buildTemplate.initUrl('game.ejs') || (0, path_1.join)(staticDir, 'game.ejs');
    if ((0, fs_extra_1.existsSync)(gameEjsTemplate)) {
        const gameJsContent = await ejs_1.default.renderFile(gameEjsTemplate, {
            applicationJs: './application.js',
            importMapFile: './src/import-map.js',
            cocosTemplate: (0, path_1.join)(staticDir, 'cocos-script.ejs'),
            alpha: 'false',
            antialias: 'true',
            useWebgl2: 'true',
        });
        (0, fs_extra_1.outputFileSync)((0, path_1.join)(destDir, 'game.js'), gameJsContent, 'utf8');
    }

    // 生成 game.json
    const gameJsonTemplate = this.buildTemplate.initUrl('game.json') || (0, path_1.join)(staticDir, 'game.json');
    if ((0, fs_extra_1.existsSync)(gameJsonTemplate)) {
        const gameJsonContent = (0, fs_extra_1.readFileSync)(gameJsonTemplate, 'utf8');
        const gameJson = JSON.parse(gameJsonContent);
        gameJson.deviceOrientation = packageOptions.orientation;
        (0, fs_extra_1.outputFileSync)((0, path_1.join)(destDir, 'game.json'), JSON.stringify(gameJson, null, 2), 'utf8');
    }

    // 生成 project.config.json
    const projectConfigTemplate = this.buildTemplate.initUrl('project.config.json') || (0, path_1.join)(staticDir, 'project.config.json');
    if ((0, fs_extra_1.existsSync)(projectConfigTemplate)) {
        const projectConfigContent = (0, fs_extra_1.readFileSync)(projectConfigTemplate, 'utf8');
        const projectConfig = JSON.parse(projectConfigContent);
        projectConfig.appid = packageOptions.appid || '';
        projectConfig.projectname = options.name || '';
        (0, fs_extra_1.outputFileSync)((0, path_1.join)(destDir, 'project.config.json'), JSON.stringify(projectConfig, null, 2), 'utf8');
    }

    // 拷贝 first-screen.js（启动屏脚本）
    const firstScreenSrc = (0, path_1.join)(staticDir, 'first-screen.js');
    if ((0, fs_extra_1.existsSync)(firstScreenSrc)) {
        (0, fs_extra_1.copyFileSync)(firstScreenSrc, (0, path_1.join)(destDir, 'first-screen.js'));
    }

    // 拷贝启动屏图片资源
    const logoSrc = (0, path_1.join)(staticDir, 'logo.png');
    const sloganSrc = (0, path_1.join)(staticDir, 'slogan.png');
    const bgSrc = (0, path_1.join)(staticDir, 'background.png');
    
    if ((0, fs_extra_1.existsSync)(logoSrc)) {
        (0, fs_extra_1.copyFileSync)(logoSrc, (0, path_1.join)(destDir, 'logo.png'));
    }
    if ((0, fs_extra_1.existsSync)(sloganSrc)) {
        (0, fs_extra_1.copyFileSync)(sloganSrc, (0, path_1.join)(destDir, 'slogan.png'));
    }
    if ((0, fs_extra_1.existsSync)(bgSrc)) {
        (0, fs_extra_1.copyFileSync)(bgSrc, (0, path_1.join)(destDir, 'background.png'));
    }
}

async function onAfterBuild(options, result) {
    // 处理 settings.json
    (0, fs_extra_1.outputFileSync)(result.paths.settings, JSON.stringify(result.settings, null, options.debug ? 4 : 0));
    
    // 将 import-map.json 转换为 import-map.js（微信小游戏 require 不支持直接加载 JSON）
    const importMapJsonPath = (0, path_1.join)(result.paths.dir, 'src/import-map.json');
    const importMapJsPath = (0, path_1.join)(result.paths.dir, 'src/import-map.js');
    if ((0, fs_extra_1.existsSync)(importMapJsonPath)) {
        const importMapContent = (0, fs_extra_1.readFileSync)(importMapJsonPath, 'utf8');
        const jsContent = `module.exports = { default: ${importMapContent} };`;
        (0, fs_extra_1.outputFileSync)(importMapJsPath, jsContent, 'utf8');
    }
    
    console.log(`[wechatgame] Build completed: ${result.paths.dir}`);
    console.log('[wechatgame] Please use WeChat Developer Tools to open the build output directory');
}
