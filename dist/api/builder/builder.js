"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BuilderApi = void 0;
const builder_1 = require("../../core/builder");
const schema_base_1 = require("../base/schema-base");
const decorator_1 = require("../decorator/decorator");
const schema_1 = require("./schema");
const plugin_1 = require("../../core/builder/manager/plugin");
class BuilderApi {
    async build(platform, options) {
        const code = schema_base_1.COMMON_STATUS.SUCCESS;
        const ret = {
            code: code,
            data: null,
        };
        try {
            const res = await (0, builder_1.build)(platform, options);
            ret.data = res;
            if (res.code !== 0 /* BuildExitCode.BUILD_SUCCESS */) {
                ret.code = schema_base_1.COMMON_STATUS.FAIL;
                ret.reason = res.reason || 'Build failed!';
            }
        }
        catch (e) {
            ret.code = schema_base_1.COMMON_STATUS.FAIL;
            console.error('build project failed:', e instanceof Error ? e.message : String(e));
            ret.reason = e instanceof Error ? e.message : String(e);
        }
        return ret;
    }
    // @tool('builder-get-preview-settings')
    // @title('获取预览设置')
    // @description('获取预览设置')
    // @result(SchemaPreviewSettingsResult)
    // async getPreviewSettings() {
    //     const code: HttpStatusCode = COMMON_STATUS.SUCCESS;
    //     const ret: CommonResultType<TPreviewSettingsResult> = {
    //         code: code,
    //         data: null,
    //     };
    //     try {
    //         ret.data = await getPreviewSettings();
    //     } catch (e) {
    //         ret.code = COMMON_STATUS.FAIL;
    //         console.error('get preview settings fail:', e instanceof Error ? e.message : String(e));
    //         ret.reason = e instanceof Error ? e.message : String(e);
    //     }
    //     return ret;
    // }
    async queryDefaultBuildConfig(platform) {
        const code = schema_base_1.COMMON_STATUS.SUCCESS;
        const ret = {
            code: code,
            data: null,
        };
        try {
            // 暂时绕过
            ret.data = await (0, builder_1.queryDefaultBuildConfigByPlatform)(platform);
        }
        catch (e) {
            ret.code = schema_base_1.COMMON_STATUS.FAIL;
            console.error('query default build config by platform fail:', e instanceof Error ? e.message : String(e));
            ret.reason = e instanceof Error ? e.message : String(e);
        }
        return ret;
    }
    async make(platform, dest) {
        const code = schema_base_1.COMMON_STATUS.SUCCESS;
        const ret = {
            code: code,
            data: null,
        };
        try {
            const res = await (0, builder_1.executeBuildStageTask)(platform, 'make', {
                dest,
                platform,
            });
            ret.data = res;
            if (res.code !== 0 /* BuildExitCode.BUILD_SUCCESS */) {
                ret.code = schema_base_1.COMMON_STATUS.FAIL;
                ret.reason = res.reason || `Make ${platform} in ${dest} failed!`;
            }
        }
        catch (e) {
            ret.code = schema_base_1.COMMON_STATUS.FAIL;
            console.error(`make project ${dest} in platform ${platform} failed:`, e instanceof Error ? e.message : String(e));
            ret.reason = e instanceof Error ? e.message : String(e);
        }
        return ret;
    }
    async run(platform, dest) {
        const code = schema_base_1.COMMON_STATUS.SUCCESS;
        const ret = {
            code: code,
            data: null,
        };
        try {
            const res = await (0, builder_1.executeBuildStageTask)(platform, 'run', {
                dest,
                platform,
            });
            ret.data = res;
            if (res.code !== 0 /* BuildExitCode.BUILD_SUCCESS */) {
                ret.code = schema_base_1.COMMON_STATUS.FAIL;
                ret.reason = res.reason || `Run ${platform} in ${dest} failed!`;
            }
        }
        catch (e) {
            ret.code = schema_base_1.COMMON_STATUS.FAIL;
            console.error('run build result failed:', e instanceof Error ? e.message : String(e));
            ret.reason = e instanceof Error ? e.message : String(e);
        }
        return ret;
    }
    async reloadPlatforms() {
        const code = schema_base_1.COMMON_STATUS.SUCCESS;
        const ret = {
            code: code,
        };
        try {
            await plugin_1.pluginManager.reload();
            const platforms = Array.from(plugin_1.pluginManager.platformRegisterInfoPool.keys());
            ret.dest = `Platforms reloaded: ${platforms.join(', ')}`;
        }
        catch (e) {
            ret.code = schema_base_1.COMMON_STATUS.FAIL;
            console.error('reload platforms failed:', e instanceof Error ? e.message : String(e));
            ret.reason = e instanceof Error ? e.message : String(e);
        }
        return ret;
    }
}
exports.BuilderApi = BuilderApi;
__decorate([
    (0, decorator_1.tool)('builder-build'),
    (0, decorator_1.title)('构建项目'),
    (0, decorator_1.description)('根据选项将项目构建成指定平台游戏包, 如项目内已经设置好构建选项，则不需要传入参数'),
    (0, decorator_1.result)(schema_1.SchemaBuildResult),
    __param(0, (0, decorator_1.param)(schema_1.SchemaPlatform)),
    __param(1, (0, decorator_1.param)(schema_1.SchemaBuildOption)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], BuilderApi.prototype, "build", null);
__decorate([
    (0, decorator_1.tool)('builder-query-default-build-config'),
    (0, decorator_1.title)('获取平台默认构建配置'),
    (0, decorator_1.description)('获取平台默认构建配置'),
    (0, decorator_1.result)(schema_1.SchemaBuildConfigResult),
    __param(0, (0, decorator_1.param)(schema_1.SchemaPlatform)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], BuilderApi.prototype, "queryDefaultBuildConfig", null);
__decorate([
    (0, decorator_1.tool)('builder-make'),
    (0, decorator_1.title)('编译构建包'),
    (0, decorator_1.description)('编译构建后的游戏包，仅部分平台支持'),
    (0, decorator_1.result)(schema_1.SchemaMakeResult),
    __param(0, (0, decorator_1.param)(schema_1.SchemaPlatformCanMake)),
    __param(1, (0, decorator_1.param)(schema_1.SchemaBuildDest)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], BuilderApi.prototype, "make", null);
__decorate([
    (0, decorator_1.tool)('builder-run'),
    (0, decorator_1.title)('运行构建结果'),
    (0, decorator_1.description)('运行构建后的游戏，不同平台的效果不同'),
    (0, decorator_1.result)(schema_1.SchemaBuildResult),
    __param(0, (0, decorator_1.param)(schema_1.SchemaPlatform)),
    __param(1, (0, decorator_1.param)(schema_1.SchemaBuildDest)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], BuilderApi.prototype, "run", null);
try {
    __decorate([
        (0, decorator_1.tool)('builder-reload-platforms'),
        (0, decorator_1.title)('热重载平台配置'),
        (0, decorator_1.description)('热重载平台配置，清除缓存并重新扫描平台目录，用于动态加载新添加的平台'),
        (0, decorator_1.result)(schema_1.SchemaResultBase),
        __metadata("design:type", Function),
        __metadata("design:paramtypes", []),
        __metadata("design:returntype", Promise)
    ], BuilderApi.prototype, "reloadPlatforms", null);
    console.log('[DEBUG] reloadPlatforms decorator executed successfully');
} catch (e) {
    console.error('[DEBUG] reloadPlatforms decorator failed:', e);
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYnVpbGRlci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3NyYy9hcGkvYnVpbGRlci9idWlsZGVyLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7Ozs7OztBQUFBLGdEQUFxRztBQUNyRyxxREFBc0Y7QUFFdEYsc0RBQWlGO0FBQ2pGLHFDQUE4VDtBQUU5VCxNQUFhLFVBQVU7SUFNYixBQUFOLEtBQUssQ0FBQyxLQUFLLENBQXdCLFFBQW1CLEVBQTRCLE9BQXNCO1FBQ3BHLE1BQU0sSUFBSSxHQUFtQiwyQkFBYSxDQUFDLE9BQU8sQ0FBQztRQUNuRCxNQUFNLEdBQUcsR0FBdUM7WUFDNUMsSUFBSSxFQUFFLElBQUk7WUFDVixJQUFJLEVBQUUsSUFBSTtTQUNiLENBQUM7UUFDRixJQUFJLENBQUM7WUFDRCxNQUFNLEdBQUcsR0FBRyxNQUFNLElBQUEsZUFBSyxFQUFDLFFBQVEsRUFBRSxPQUFPLENBQUMsQ0FBQztZQUMzQyxHQUFHLENBQUMsSUFBSSxHQUFHLEdBQXVCLENBQUM7WUFDbkMsSUFBSSxHQUFHLENBQUMsSUFBSSx3Q0FBZ0MsRUFBRSxDQUFDO2dCQUMzQyxHQUFHLENBQUMsSUFBSSxHQUFHLDJCQUFhLENBQUMsSUFBSSxDQUFDO2dCQUM5QixHQUFHLENBQUMsTUFBTSxHQUFHLEdBQUcsQ0FBQyxNQUFNLElBQUksZUFBZSxDQUFDO1lBQy9DLENBQUM7UUFDTCxDQUFDO1FBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztZQUNULEdBQUcsQ0FBQyxJQUFJLEdBQUcsMkJBQWEsQ0FBQyxJQUFJLENBQUM7WUFDOUIsT0FBTyxDQUFDLEtBQUssQ0FBQyx1QkFBdUIsRUFBRSxDQUFDLFlBQVksS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQztZQUNuRixHQUFHLENBQUMsTUFBTSxHQUFHLENBQUMsWUFBWSxLQUFLLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUM1RCxDQUFDO1FBQ0QsT0FBTyxHQUFHLENBQUM7SUFDZixDQUFDO0lBRUQsd0NBQXdDO0lBQ3hDLG1CQUFtQjtJQUNuQix5QkFBeUI7SUFDekIsdUNBQXVDO0lBQ3ZDLCtCQUErQjtJQUMvQiwwREFBMEQ7SUFDMUQsOERBQThEO0lBQzlELHNCQUFzQjtJQUN0QixzQkFBc0I7SUFDdEIsU0FBUztJQUNULFlBQVk7SUFDWixpREFBaUQ7SUFDakQsb0JBQW9CO0lBQ3BCLHlDQUF5QztJQUN6QyxtR0FBbUc7SUFDbkcsbUVBQW1FO0lBQ25FLFFBQVE7SUFDUixrQkFBa0I7SUFDbEIsSUFBSTtJQU1FLEFBQU4sS0FBSyxDQUFDLHVCQUF1QixDQUF3QixRQUFtQjtRQUNwRSxNQUFNLElBQUksR0FBbUIsMkJBQWEsQ0FBQyxPQUFPLENBQUM7UUFDbkQsTUFBTSxHQUFHLEdBQXlDO1lBQzlDLElBQUksRUFBRSxJQUFJO1lBQ1YsSUFBSSxFQUFFLElBQUk7U0FDYixDQUFDO1FBRUYsSUFBSSxDQUFDO1lBQ0QsT0FBTztZQUNQLEdBQUcsQ0FBQyxJQUFJLEdBQUcsTUFBTSxJQUFBLDJDQUFpQyxFQUFDLFFBQVEsQ0FBa0MsQ0FBQztRQUNsRyxDQUFDO1FBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztZQUNULEdBQUcsQ0FBQyxJQUFJLEdBQUcsMkJBQWEsQ0FBQyxJQUFJLENBQUM7WUFDOUIsT0FBTyxDQUFDLEtBQUssQ0FBQyw4Q0FBOEMsRUFBRSxDQUFDLFlBQVksS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQztZQUMxRyxHQUFHLENBQUMsTUFBTSxHQUFHLENBQUMsWUFBWSxLQUFLLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUM1RCxDQUFDO1FBQ0QsT0FBTyxHQUFHLENBQUM7SUFDZixDQUFDO0lBTUssQUFBTixLQUFLLENBQUMsSUFBSSxDQUErQixRQUEwQixFQUEwQixJQUFnQjtRQUN6RyxNQUFNLElBQUksR0FBbUIsMkJBQWEsQ0FBQyxPQUFPLENBQUM7UUFDbkQsTUFBTSxHQUFHLEdBQXNDO1lBQzNDLElBQUksRUFBRSxJQUFJO1lBQ1YsSUFBSSxFQUFFLElBQUk7U0FDYixDQUFDO1FBQ0YsSUFBSSxDQUFDO1lBQ0QsTUFBTSxHQUFHLEdBQUcsTUFBTSxJQUFBLCtCQUFxQixFQUFDLFFBQVEsRUFBRSxNQUFNLEVBQUU7Z0JBQ3RELElBQUk7Z0JBQ0osUUFBUTthQUNYLENBQUMsQ0FBQztZQUNILEdBQUcsQ0FBQyxJQUFJLEdBQUcsR0FBc0IsQ0FBQztZQUNsQyxJQUFJLEdBQUcsQ0FBQyxJQUFJLHdDQUFnQyxFQUFFLENBQUM7Z0JBQzNDLEdBQUcsQ0FBQyxJQUFJLEdBQUcsMkJBQWEsQ0FBQyxJQUFJLENBQUM7Z0JBQzlCLEdBQUcsQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDLE1BQU0sSUFBSSxRQUFRLFFBQVEsT0FBTyxJQUFJLFVBQVUsQ0FBQztZQUNyRSxDQUFDO1FBQ0wsQ0FBQztRQUFDLE9BQU8sQ0FBQyxFQUFFLENBQUM7WUFDVCxHQUFHLENBQUMsSUFBSSxHQUFHLDJCQUFhLENBQUMsSUFBSSxDQUFDO1lBQzlCLE9BQU8sQ0FBQyxLQUFLLENBQUMsZ0JBQWdCLElBQUksZ0JBQWdCLFFBQVEsVUFBVSxFQUFFLENBQUMsWUFBWSxLQUFLLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDO1lBQ2xILEdBQUcsQ0FBQyxNQUFNLEdBQUcsQ0FBQyxZQUFZLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxDQUFDO1FBQzVELENBQUM7UUFDRCxPQUFPLEdBQUcsQ0FBQztJQUNmLENBQUM7SUFNSyxBQUFOLEtBQUssQ0FBQyxHQUFHLENBQXdCLFFBQW1CLEVBQTBCLElBQWdCO1FBQzFGLE1BQU0sSUFBSSxHQUFtQiwyQkFBYSxDQUFDLE9BQU8sQ0FBQztRQUNuRCxNQUFNLEdBQUcsR0FBcUM7WUFDMUMsSUFBSSxFQUFFLElBQUk7WUFDVixJQUFJLEVBQUUsSUFBSTtTQUNiLENBQUM7UUFDRixJQUFJLENBQUM7WUFDRCxNQUFNLEdBQUcsR0FBRyxNQUFNLElBQUEsK0JBQXFCLEVBQUMsUUFBUSxFQUFFLEtBQUssRUFBRTtnQkFDckQsSUFBSTtnQkFDSixRQUFRO2FBQ1gsQ0FBQyxDQUFDO1lBQ0gsR0FBRyxDQUFDLElBQUksR0FBRyxHQUFHLENBQUM7WUFDZixJQUFJLEdBQUcsQ0FBQyxJQUFJLHdDQUFnQyxFQUFFLENBQUM7Z0JBQzNDLEdBQUcsQ0FBQyxJQUFJLEdBQUcsMkJBQWEsQ0FBQyxJQUFJLENBQUM7Z0JBQzlCLEdBQUcsQ0FBQyxNQUFNLEdBQUcsR0FBRyxDQUFDLE1BQU0sSUFBSSxPQUFPLFFBQVEsT0FBTyxJQUFJLFVBQVUsQ0FBQztZQUNwRSxDQUFDO1FBQ0wsQ0FBQztRQUFDLE9BQU8sQ0FBQyxFQUFFLENBQUM7WUFDVCxHQUFHLENBQUMsSUFBSSxHQUFHLDJCQUFhLENBQUMsSUFBSSxDQUFDO1lBQzlCLE9BQU8sQ0FBQyxLQUFLLENBQUMsMEJBQTBCLEVBQUUsQ0FBQyxZQUFZLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUM7WUFDdEYsR0FBRyxDQUFDLE1BQU0sR0FBRyxDQUFDLFlBQVksS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUM7UUFDNUQsQ0FBQztRQUNELE9BQU8sR0FBRyxDQUFDO0lBQ2YsQ0FBQztDQUNKO0FBNUhELGdDQTRIQztBQXRIUztJQUpMLElBQUEsZ0JBQUksRUFBQyxlQUFlLENBQUM7SUFDckIsSUFBQSxpQkFBSyxFQUFDLE1BQU0sQ0FBQztJQUNiLElBQUEsdUJBQVcsRUFBQywyQ0FBMkMsQ0FBQztJQUN4RCxJQUFBLGtCQUFNLEVBQUMsMEJBQWlCLENBQUM7SUFDYixXQUFBLElBQUEsaUJBQUssRUFBQyx1QkFBYyxDQUFDLENBQUE7SUFBdUIsV0FBQSxJQUFBLGlCQUFLLEVBQUMsMEJBQWlCLENBQUMsQ0FBQTs7Ozt1Q0FtQmhGO0FBMEJLO0lBSkwsSUFBQSxnQkFBSSxFQUFDLG9DQUFvQyxDQUFDO0lBQzFDLElBQUEsaUJBQUssRUFBQyxZQUFZLENBQUM7SUFDbkIsSUFBQSx1QkFBVyxFQUFDLFlBQVksQ0FBQztJQUN6QixJQUFBLGtCQUFNLEVBQUMsZ0NBQXVCLENBQUM7SUFDRCxXQUFBLElBQUEsaUJBQUssRUFBQyx1QkFBYyxDQUFDLENBQUE7Ozs7eURBZ0JuRDtBQU1LO0lBSkwsSUFBQSxnQkFBSSxFQUFDLGNBQWMsQ0FBQztJQUNwQixJQUFBLGlCQUFLLEVBQUMsT0FBTyxDQUFDO0lBQ2QsSUFBQSx1QkFBVyxFQUFDLG1CQUFtQixDQUFDO0lBQ2hDLElBQUEsa0JBQU0sRUFBQyx5QkFBZ0IsQ0FBQztJQUNiLFdBQUEsSUFBQSxpQkFBSyxFQUFDLDhCQUFxQixDQUFDLENBQUE7SUFBOEIsV0FBQSxJQUFBLGlCQUFLLEVBQUMsd0JBQWUsQ0FBQyxDQUFBOzs7O3NDQXNCM0Y7QUFNSztJQUpMLElBQUEsZ0JBQUksRUFBQyxhQUFhLENBQUM7SUFDbkIsSUFBQSxpQkFBSyxFQUFDLFFBQVEsQ0FBQztJQUNmLElBQUEsdUJBQVcsRUFBQyxvQkFBb0IsQ0FBQztJQUNqQyxJQUFBLGtCQUFNLEVBQUMsMEJBQWlCLENBQUM7SUFDZixXQUFBLElBQUEsaUJBQUssRUFBQyx1QkFBYyxDQUFDLENBQUE7SUFBdUIsV0FBQSxJQUFBLGlCQUFLLEVBQUMsd0JBQWUsQ0FBQyxDQUFBOzs7O3FDQXNCNUUiLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgeyBidWlsZCwgZXhlY3V0ZUJ1aWxkU3RhZ2VUYXNrLCBxdWVyeURlZmF1bHRCdWlsZENvbmZpZ0J5UGxhdGZvcm0gfSBmcm9tICcuLi8uLi9jb3JlL2J1aWxkZXInO1xuaW1wb3J0IHsgSHR0cFN0YXR1c0NvZGUsIENPTU1PTl9TVEFUVVMsIENvbW1vblJlc3VsdFR5cGUgfSBmcm9tICcuLi9iYXNlL3NjaGVtYS1iYXNlJztcbmltcG9ydCB7IEJ1aWxkRXhpdENvZGUsIElCdWlsZENvbW1hbmRPcHRpb24gfSBmcm9tICcuLi8uLi9jb3JlL2J1aWxkZXIvQHR5cGVzL3Byb3RlY3RlZCc7XG5pbXBvcnQgeyBkZXNjcmlwdGlvbiwgcGFyYW0sIHJlc3VsdCwgdGl0bGUsIHRvb2wgfSBmcm9tICcuLi9kZWNvcmF0b3IvZGVjb3JhdG9yJztcbmltcG9ydCB7IFNjaGVtYUJ1aWxkQ29uZmlnUmVzdWx0LCBTY2hlbWFCdWlsZE9wdGlvbiwgU2NoZW1hQnVpbGRSZXN1bHQsIFNjaGVtYVBsYXRmb3JtLCBTY2hlbWFCdWlsZERlc3QsIFNjaGVtYVJ1blJlc3VsdCwgVEJ1aWxkQ29uZmlnUmVzdWx0LCBUQnVpbGRPcHRpb24sIFRCdWlsZFJlc3VsdERhdGEsIFRQbGF0Zm9ybSwgVEJ1aWxkRGVzdCwgVFJ1blJlc3VsdCwgU2NoZW1hUGxhdGZvcm1DYW5NYWtlLCBUUGxhdGZvcm1DYW5NYWtlLCBJTWFrZVJlc3VsdERhdGEsIElSdW5SZXN1bHREYXRhLCBTY2hlbWFNYWtlUmVzdWx0IH0gZnJvbSAnLi9zY2hlbWEnO1xuXG5leHBvcnQgY2xhc3MgQnVpbGRlckFwaSB7XG5cbiAgICBAdG9vbCgnYnVpbGRlci1idWlsZCcpXG4gICAgQHRpdGxlKCfmnoTlu7rpobnnm64nKVxuICAgIEBkZXNjcmlwdGlvbign5qC55o2u6YCJ6aG55bCG6aG555uu5p6E5bu65oiQ5oyH5a6a5bmz5Y+w5ri45oiP5YyFLCDlpoLpobnnm67lhoXlt7Lnu4/orr7nva7lpb3mnoTlu7rpgInpobnvvIzliJnkuI3pnIDopoHkvKDlhaXlj4LmlbAnKVxuICAgIEByZXN1bHQoU2NoZW1hQnVpbGRSZXN1bHQpXG4gICAgYXN5bmMgYnVpbGQoQHBhcmFtKFNjaGVtYVBsYXRmb3JtKSBwbGF0Zm9ybTogVFBsYXRmb3JtLCBAcGFyYW0oU2NoZW1hQnVpbGRPcHRpb24pIG9wdGlvbnM/OiBUQnVpbGRPcHRpb24pIHtcbiAgICAgICAgY29uc3QgY29kZTogSHR0cFN0YXR1c0NvZGUgPSBDT01NT05fU1RBVFVTLlNVQ0NFU1M7XG4gICAgICAgIGNvbnN0IHJldDogQ29tbW9uUmVzdWx0VHlwZTxUQnVpbGRSZXN1bHREYXRhPiA9IHtcbiAgICAgICAgICAgIGNvZGU6IGNvZGUsXG4gICAgICAgICAgICBkYXRhOiBudWxsLFxuICAgICAgICB9O1xuICAgICAgICB0cnkge1xuICAgICAgICAgICAgY29uc3QgcmVzID0gYXdhaXQgYnVpbGQocGxhdGZvcm0sIG9wdGlvbnMpO1xuICAgICAgICAgICAgcmV0LmRhdGEgPSByZXMgYXMgVEJ1aWxkUmVzdWx0RGF0YTtcbiAgICAgICAgICAgIGlmIChyZXMuY29kZSAhPT0gQnVpbGRFeGl0Q29kZS5CVUlMRF9TVUNDRVNTKSB7XG4gICAgICAgICAgICAgICAgcmV0LmNvZGUgPSBDT01NT05fU1RBVFVTLkZBSUw7XG4gICAgICAgICAgICAgICAgcmV0LnJlYXNvbiA9IHJlcy5yZWFzb24gfHwgJ0J1aWxkIGZhaWxlZCEnO1xuICAgICAgICAgICAgfVxuICAgICAgICB9IGNhdGNoIChlKSB7XG4gICAgICAgICAgICByZXQuY29kZSA9IENPTU1PTl9TVEFUVVMuRkFJTDtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ2J1aWxkIHByb2plY3QgZmFpbGVkOicsIGUgaW5zdGFuY2VvZiBFcnJvciA/IGUubWVzc2FnZSA6IFN0cmluZyhlKSk7XG4gICAgICAgICAgICByZXQucmVhc29uID0gZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpO1xuICAgICAgICB9XG4gICAgICAgIHJldHVybiByZXQ7XG4gICAgfVxuXG4gICAgLy8gQHRvb2woJ2J1aWxkZXItZ2V0LXByZXZpZXctc2V0dGluZ3MnKVxuICAgIC8vIEB0aXRsZSgn6I635Y+W6aKE6KeI6K6+572uJylcbiAgICAvLyBAZGVzY3JpcHRpb24oJ+iOt+WPlumihOiniOiuvue9ricpXG4gICAgLy8gQHJlc3VsdChTY2hlbWFQcmV2aWV3U2V0dGluZ3NSZXN1bHQpXG4gICAgLy8gYXN5bmMgZ2V0UHJldmlld1NldHRpbmdzKCkge1xuICAgIC8vICAgICBjb25zdCBjb2RlOiBIdHRwU3RhdHVzQ29kZSA9IENPTU1PTl9TVEFUVVMuU1VDQ0VTUztcbiAgICAvLyAgICAgY29uc3QgcmV0OiBDb21tb25SZXN1bHRUeXBlPFRQcmV2aWV3U2V0dGluZ3NSZXN1bHQ+ID0ge1xuICAgIC8vICAgICAgICAgY29kZTogY29kZSxcbiAgICAvLyAgICAgICAgIGRhdGE6IG51bGwsXG4gICAgLy8gICAgIH07XG4gICAgLy8gICAgIHRyeSB7XG4gICAgLy8gICAgICAgICByZXQuZGF0YSA9IGF3YWl0IGdldFByZXZpZXdTZXR0aW5ncygpO1xuICAgIC8vICAgICB9IGNhdGNoIChlKSB7XG4gICAgLy8gICAgICAgICByZXQuY29kZSA9IENPTU1PTl9TVEFUVVMuRkFJTDtcbiAgICAvLyAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ2dldCBwcmV2aWV3IHNldHRpbmdzIGZhaWw6JywgZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpKTtcbiAgICAvLyAgICAgICAgIHJldC5yZWFzb24gPSBlIGluc3RhbmNlb2YgRXJyb3IgPyBlLm1lc3NhZ2UgOiBTdHJpbmcoZSk7XG4gICAgLy8gICAgIH1cbiAgICAvLyAgICAgcmV0dXJuIHJldDtcbiAgICAvLyB9XG5cbiAgICBAdG9vbCgnYnVpbGRlci1xdWVyeS1kZWZhdWx0LWJ1aWxkLWNvbmZpZycpXG4gICAgQHRpdGxlKCfojrflj5blubPlj7Dpu5jorqTmnoTlu7rphY3nva4nKVxuICAgIEBkZXNjcmlwdGlvbign6I635Y+W5bmz5Y+w6buY6K6k5p6E5bu66YWN572uJylcbiAgICBAcmVzdWx0KFNjaGVtYUJ1aWxkQ29uZmlnUmVzdWx0KVxuICAgIGFzeW5jIHF1ZXJ5RGVmYXVsdEJ1aWxkQ29uZmlnKEBwYXJhbShTY2hlbWFQbGF0Zm9ybSkgcGxhdGZvcm06IFRQbGF0Zm9ybSkge1xuICAgICAgICBjb25zdCBjb2RlOiBIdHRwU3RhdHVzQ29kZSA9IENPTU1PTl9TVEFUVVMuU1VDQ0VTUztcbiAgICAgICAgY29uc3QgcmV0OiBDb21tb25SZXN1bHRUeXBlPFRCdWlsZENvbmZpZ1Jlc3VsdD4gPSB7XG4gICAgICAgICAgICBjb2RlOiBjb2RlLFxuICAgICAgICAgICAgZGF0YTogbnVsbCxcbiAgICAgICAgfTtcblxuICAgICAgICB0cnkge1xuICAgICAgICAgICAgLy8g5pqC5pe257uV6L+HXG4gICAgICAgICAgICByZXQuZGF0YSA9IGF3YWl0IHF1ZXJ5RGVmYXVsdEJ1aWxkQ29uZmlnQnlQbGF0Zm9ybShwbGF0Zm9ybSkgYXMgdW5rbm93biBhcyBUQnVpbGRDb25maWdSZXN1bHQ7XG4gICAgICAgIH0gY2F0Y2ggKGUpIHtcbiAgICAgICAgICAgIHJldC5jb2RlID0gQ09NTU9OX1NUQVRVUy5GQUlMO1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcigncXVlcnkgZGVmYXVsdCBidWlsZCBjb25maWcgYnkgcGxhdGZvcm0gZmFpbDonLCBlIGluc3RhbmNlb2YgRXJyb3IgPyBlLm1lc3NhZ2UgOiBTdHJpbmcoZSkpO1xuICAgICAgICAgICAgcmV0LnJlYXNvbiA9IGUgaW5zdGFuY2VvZiBFcnJvciA/IGUubWVzc2FnZSA6IFN0cmluZyhlKTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gcmV0O1xuICAgIH1cblxuICAgIEB0b29sKCdidWlsZGVyLW1ha2UnKVxuICAgIEB0aXRsZSgn57yW6K+R5p6E5bu65YyFJylcbiAgICBAZGVzY3JpcHRpb24oJ+e8luivkeaehOW7uuWQjueahOa4uOaIj+WMhe+8jOS7hemDqOWIhuW5s+WPsOaUr+aMgScpXG4gICAgQHJlc3VsdChTY2hlbWFNYWtlUmVzdWx0KVxuICAgIGFzeW5jIG1ha2UoQHBhcmFtKFNjaGVtYVBsYXRmb3JtQ2FuTWFrZSkgcGxhdGZvcm06IFRQbGF0Zm9ybUNhbk1ha2UsIEBwYXJhbShTY2hlbWFCdWlsZERlc3QpIGRlc3Q6IFRCdWlsZERlc3QpIHtcbiAgICAgICAgY29uc3QgY29kZTogSHR0cFN0YXR1c0NvZGUgPSBDT01NT05fU1RBVFVTLlNVQ0NFU1M7XG4gICAgICAgIGNvbnN0IHJldDogQ29tbW9uUmVzdWx0VHlwZTxJTWFrZVJlc3VsdERhdGE+ID0ge1xuICAgICAgICAgICAgY29kZTogY29kZSxcbiAgICAgICAgICAgIGRhdGE6IG51bGwsXG4gICAgICAgIH07XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBjb25zdCByZXMgPSBhd2FpdCBleGVjdXRlQnVpbGRTdGFnZVRhc2socGxhdGZvcm0sICdtYWtlJywge1xuICAgICAgICAgICAgICAgIGRlc3QsXG4gICAgICAgICAgICAgICAgcGxhdGZvcm0sXG4gICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIHJldC5kYXRhID0gcmVzIGFzIElNYWtlUmVzdWx0RGF0YTtcbiAgICAgICAgICAgIGlmIChyZXMuY29kZSAhPT0gQnVpbGRFeGl0Q29kZS5CVUlMRF9TVUNDRVNTKSB7XG4gICAgICAgICAgICAgICAgcmV0LmNvZGUgPSBDT01NT05fU1RBVFVTLkZBSUw7XG4gICAgICAgICAgICAgICAgcmV0LnJlYXNvbiA9IHJlcy5yZWFzb24gfHwgYE1ha2UgJHtwbGF0Zm9ybX0gaW4gJHtkZXN0fSBmYWlsZWQhYDtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfSBjYXRjaCAoZSkge1xuICAgICAgICAgICAgcmV0LmNvZGUgPSBDT01NT05fU1RBVFVTLkZBSUw7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKGBtYWtlIHByb2plY3QgJHtkZXN0fSBpbiBwbGF0Zm9ybSAke3BsYXRmb3JtfSBmYWlsZWQ6YCwgZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpKTtcbiAgICAgICAgICAgIHJldC5yZWFzb24gPSBlIGluc3RhbmNlb2YgRXJyb3IgPyBlLm1lc3NhZ2UgOiBTdHJpbmcoZSk7XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIHJldDtcbiAgICB9XG5cbiAgICBAdG9vbCgnYnVpbGRlci1ydW4nKVxuICAgIEB0aXRsZSgn6L+Q6KGM5p6E5bu657uT5p6cJylcbiAgICBAZGVzY3JpcHRpb24oJ+i/kOihjOaehOW7uuWQjueahOa4uOaIj++8jOS4jeWQjOW5s+WPsOeahOaViOaenOS4jeWQjCcpXG4gICAgQHJlc3VsdChTY2hlbWFCdWlsZFJlc3VsdClcbiAgICBhc3luYyBydW4oQHBhcmFtKFNjaGVtYVBsYXRmb3JtKSBwbGF0Zm9ybTogVFBsYXRmb3JtLCBAcGFyYW0oU2NoZW1hQnVpbGREZXN0KSBkZXN0OiBUQnVpbGREZXN0KTogUHJvbWlzZTxDb21tb25SZXN1bHRUeXBlPElSdW5SZXN1bHREYXRhPj4ge1xuICAgICAgICBjb25zdCBjb2RlOiBIdHRwU3RhdHVzQ29kZSA9IENPTU1PTl9TVEFUVVMuU1VDQ0VTUztcbiAgICAgICAgY29uc3QgcmV0OiBDb21tb25SZXN1bHRUeXBlPElSdW5SZXN1bHREYXRhPiA9IHtcbiAgICAgICAgICAgIGNvZGU6IGNvZGUsXG4gICAgICAgICAgICBkYXRhOiBudWxsLFxuICAgICAgICB9O1xuICAgICAgICB0cnkge1xuICAgICAgICAgICAgY29uc3QgcmVzID0gYXdhaXQgZXhlY3V0ZUJ1aWxkU3RhZ2VUYXNrKHBsYXRmb3JtLCAncnVuJywge1xuICAgICAgICAgICAgICAgIGRlc3QsXG4gICAgICAgICAgICAgICAgcGxhdGZvcm0sXG4gICAgICAgICAgICB9KTtcbiAgICAgICAgICAgIHJldC5kYXRhID0gcmVzO1xuICAgICAgICAgICAgaWYgKHJlcy5jb2RlICE9PSBCdWlsZEV4aXRDb2RlLkJVSUxEX1NVQ0NFU1MpIHtcbiAgICAgICAgICAgICAgICByZXQuY29kZSA9IENPTU1PTl9TVEFUVVMuRkFJTDtcbiAgICAgICAgICAgICAgICByZXQucmVhc29uID0gcmVzLnJlYXNvbiB8fCBgUnVuICR7cGxhdGZvcm19IGluICR7ZGVzdH0gZmFpbGVkIWA7XG4gICAgICAgICAgICB9XG4gICAgICAgIH0gY2F0Y2ggKGUpIHtcbiAgICAgICAgICAgIHJldC5jb2RlID0gQ09NTU9OX1NUQVRVUy5GQUlMO1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcigncnVuIGJ1aWxkIHJlc3VsdCBmYWlsZWQ6JywgZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpKTtcbiAgICAgICAgICAgIHJldC5yZWFzb24gPSBlIGluc3RhbmNlb2YgRXJyb3IgPyBlLm1lc3NhZ2UgOiBTdHJpbmcoZSk7XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIHJldDtcbiAgICB9XG59Il19