'use strict';
Object.defineProperty(exports, "__esModule", { value: true });
const path_1 = require("path");
const global_1 = require("../../../../global");
const PLATFORM = 'wechatgame';

const buildTemplateDir = (0, path_1.join)(global_1.GlobalPaths.staticDir, `build-templates/${PLATFORM}`);

const config = {
    displayName: 'i18n:wechatgame.title',
    platformType: 'MiniGame',
    doc: 'editor/publish/publish-wechatgame.html',
    hooks: './hooks',
    textureCompressConfig: {
        platformType: 'minigame',
        support: {
            rgb: [
                'etc2_rgb',
                'etc1_rgb',
                'pvrtc_4bits_rgb',
                'pvrtc_2bits_rgb',
                'astc_4x4',
                'astc_5x5',
                'astc_6x6',
                'astc_8x8',
                'astc_10x5',
                'astc_10x10',
                'astc_12x12',
            ],
            rgba: [
                'etc2_rgba',
                'etc1_rgb_a',
                'pvrtc_4bits_rgb_a',
                'pvrtc_4bits_rgba',
                'pvrtc_2bits_rgb_a',
                'pvrtc_2bits_rgba',
                'astc_4x4',
                'astc_5x5',
                'astc_6x6',
                'astc_8x8',
                'astc_10x5',
                'astc_10x10',
                'astc_12x12',
            ],
        },
    },
    assetBundleConfig: {
        supportedCompressionTypes: ['none', 'merge_dep', 'merge_all_json', 'subpackage'],
        platformType: 'minigame',
    },
    commonOptions: {
        polyfills: {
            default: {
                asyncFunctions: true,
            },
        },
        nativeCodeBundleMode: {
            default: 'wasm',
        },
    },
    options: {
        appid: {
            label: 'i18n:wechatgame.options.appid',
            type: 'string',
            default: '',
            description: 'i18n:wechatgame.tips.appid',
        },
        orientation: {
            label: 'i18n:wechatgame.options.orientation',
            default: 'portrait',
            type: 'enum',
            items: ['landscape', 'portrait'],
        },
        separateEngine: {
            label: 'i18n:wechatgame.options.separateEngine',
            type: 'boolean',
            default: false,
            description: 'i18n:wechatgame.tips.separateEngine',
        },
        subpackages: {
            label: 'i18n:wechatgame.options.subpackages',
            type: 'boolean',
            default: false,
            description: 'i18n:wechatgame.tips.subpackages',
        },
        wasmSubpackage: {
            label: 'i18n:wechatgame.options.wasmSubpackage',
            type: 'boolean',
            default: false,
            description: 'i18n:wechatgame.tips.wasmSubpackage',
        },
    },
    buildTemplateConfig: {
        templates: ['game.ejs', 'game.json', 'project.config.json'].map((url) => {
            return {
                path: (0, path_1.join)(buildTemplateDir, url),
                destUrl: url.replace('.ejs', '.js'),
            };
        }),
        version: '1.0.0',
    },
};
exports.default = config;
