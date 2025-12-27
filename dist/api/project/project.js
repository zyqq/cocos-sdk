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
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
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
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProjectApi = void 0;
const decorator_1 = require("../decorator/decorator");
const schema_base_1 = require("../base/schema-base");
const zod_1 = __importDefault(require("zod"));
class ProjectApi {
    /**
     * 打开 Cocos Creator 项目
     */
    async open(projectPath) {
        let code = schema_base_1.COMMON_STATUS.SUCCESS;
        try {
            const { projectManager } = await Promise.resolve().then(() => __importStar(require('../../core/project-manager')));
            await projectManager.open(projectPath);
        }
        catch (e) {
            code = schema_base_1.COMMON_STATUS.FAIL;
            console.error('open project fail:', e instanceof Error ? e.message : String(e) + ' path: ' + projectPath);
        }
        return {
            code: code,
            data: code === schema_base_1.COMMON_STATUS.SUCCESS
        };
    }
    /**
     * 关闭当前 Cocos Creator 项目
     */
    async close() {
        let code = schema_base_1.COMMON_STATUS.SUCCESS;
        try {
            const { projectManager } = await Promise.resolve().then(() => __importStar(require('../../core/project-manager')));
            await projectManager.close();
        }
        catch (e) {
            code = schema_base_1.COMMON_STATUS.FAIL;
            console.error('close project fail:', e instanceof Error ? e.message : String(e));
        }
        return {
            code: code,
            data: code === schema_base_1.COMMON_STATUS.SUCCESS
        };
    }
}
exports.ProjectApi = ProjectApi;
__decorate([
    (0, decorator_1.tool)('project-open'),
    (0, decorator_1.title)('打开 Cocos Creator 项目'),
    (0, decorator_1.description)('打开指定路径的 Cocos Creator 项目，初始化项目环境并加载项目配置。项目路径必须是绝对路径，指向包含 assets 目录的项目根目录。成功打开后可以进行后续的资源管理、构建等操作。在无项目模式下启动 MCP Server 后，必须先调用此工具打开项目才能使用其他功能。'),
    (0, decorator_1.result)(zod_1.default.boolean().describe('项目打开结果，true 表示成功，false 表示失败')),
    __param(0, (0, decorator_1.param)(schema_base_1.SchemaProjectPath)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], ProjectApi.prototype, "open", null);
__decorate([
    (0, decorator_1.tool)('project-close'),
    (0, decorator_1.title)('关闭当前 Cocos Creator 项目'),
    (0, decorator_1.description)('关闭当前打开的 Cocos Creator 项目，清理项目相关的内存状态和资源。关闭后需要重新打开项目才能进行后续操作。建议在完成所有项目操作后调用此方法释放资源。'),
    (0, decorator_1.result)(zod_1.default.boolean().describe('项目关闭结果，true 表示成功，false 表示失败')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], ProjectApi.prototype, "close", null);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicHJvamVjdC5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3NyYy9hcGkvcHJvamVjdC9wcm9qZWN0LnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUFBLHNEQUFpRjtBQUNqRixxREFBeUc7QUFDekcsOENBQW9CO0FBRXBCLE1BQWEsVUFBVTtJQUVuQixrQ0FBa0M7SUFDbEMsd0JBQXdCO0lBSWxCLEFBQU4sS0FBSyxDQUFDLElBQUksQ0FBMkIsV0FBbUI7UUFDcEQsSUFBSSxJQUFJLEdBQW1CLDJCQUFhLENBQUMsT0FBTyxDQUFDO1FBQ2pELElBQUksQ0FBQztZQUNELE1BQU0sRUFBRSxjQUFjLEVBQUUsR0FBRyx3REFBYSw0QkFBNEIsR0FBQyxDQUFDO1lBQ3RFLE1BQU0sY0FBYyxDQUFDLElBQUksQ0FBQyxXQUFXLENBQUMsQ0FBQztRQUMzQyxDQUFDO1FBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztZQUNULElBQUksR0FBRywyQkFBYSxDQUFDLElBQUksQ0FBQztZQUMxQixPQUFPLENBQUMsS0FBSyxDQUFDLG9CQUFvQixFQUFFLENBQUMsWUFBWSxLQUFLLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsR0FBRyxTQUFTLEdBQUcsV0FBVyxDQUFDLENBQUM7UUFDOUcsQ0FBQztRQUVELE9BQU87WUFDSCxJQUFJLEVBQUUsSUFBSTtZQUNWLElBQUksRUFBRSxJQUFJLEtBQUssMkJBQWEsQ0FBQyxPQUFPO1NBQ3ZDLENBQUM7SUFDTixDQUFDO0lBRUQsa0NBQWtDO0lBQ2xDLHlCQUF5QjtJQUluQixBQUFOLEtBQUssQ0FBQyxLQUFLO1FBQ1AsSUFBSSxJQUFJLEdBQW1CLDJCQUFhLENBQUMsT0FBTyxDQUFDO1FBQ2pELElBQUksQ0FBQztZQUNELE1BQU0sRUFBRSxjQUFjLEVBQUUsR0FBRyx3REFBYSw0QkFBNEIsR0FBQyxDQUFDO1lBQ3RFLE1BQU0sY0FBYyxDQUFDLEtBQUssRUFBRSxDQUFDO1FBQ2pDLENBQUM7UUFBQyxPQUFPLENBQUMsRUFBRSxDQUFDO1lBQ1QsSUFBSSxHQUFHLDJCQUFhLENBQUMsSUFBSSxDQUFDO1lBQzFCLE9BQU8sQ0FBQyxLQUFLLENBQUMscUJBQXFCLEVBQUUsQ0FBQyxZQUFZLEtBQUssQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUM7UUFDckYsQ0FBQztRQUVELE9BQU87WUFDSCxJQUFJLEVBQUUsSUFBSTtZQUNWLElBQUksRUFBRSxJQUFJLEtBQUssMkJBQWEsQ0FBQyxPQUFPO1NBQ3ZDLENBQUM7SUFDTixDQUFDO0NBQ0o7QUEzQ0QsZ0NBMkNDO0FBcENTO0lBSEwsSUFBQSxpQkFBSyxFQUFDLHFCQUFxQixDQUFDO0lBQzVCLElBQUEsdUJBQVcsRUFBQyxzR0FBc0csQ0FBQztJQUNuSCxJQUFBLGtCQUFNLEVBQUMsYUFBQyxDQUFDLE9BQU8sRUFBRSxDQUFDLFFBQVEsQ0FBQyw2QkFBNkIsQ0FBQyxDQUFDO0lBQ2hELFdBQUEsSUFBQSxpQkFBSyxFQUFDLCtCQUFpQixDQUFDLENBQUE7Ozs7c0NBY25DO0FBT0s7SUFITCxJQUFBLGlCQUFLLEVBQUMsdUJBQXVCLENBQUM7SUFDOUIsSUFBQSx1QkFBVyxFQUFDLG9GQUFvRixDQUFDO0lBQ2pHLElBQUEsa0JBQU0sRUFBQyxhQUFDLENBQUMsT0FBTyxFQUFFLENBQUMsUUFBUSxDQUFDLDZCQUE2QixDQUFDLENBQUM7Ozs7dUNBZTNEIiwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgdG9vbCwgcGFyYW0sIHRpdGxlLCBkZXNjcmlwdGlvbiwgcmVzdWx0IH0gZnJvbSAnLi4vZGVjb3JhdG9yL2RlY29yYXRvcic7XG5pbXBvcnQgeyBDT01NT05fU1RBVFVTLCBDb21tb25SZXN1bHRUeXBlLCBIdHRwU3RhdHVzQ29kZSwgU2NoZW1hUHJvamVjdFBhdGggfSBmcm9tICcuLi9iYXNlL3NjaGVtYS1iYXNlJztcbmltcG9ydCB6IGZyb20gJ3pvZCc7XG5cbmV4cG9ydCBjbGFzcyBQcm9qZWN0QXBpIHtcblxuICAgIC8vdG9kbzog5a6e546w5YWz6Zet6aG555uu55qE5Yqf6IO977yM55uu5YmN5ZCv5YqoIG1jcCDkvJrpu5jorqTmiZPlvIDpobnnm65cbiAgICAvLyBAdG9vbCgncHJvamVjdC1vcGVuJylcbiAgICBAdGl0bGUoJ+aJk+W8gCBDb2NvcyBDcmVhdG9yIOmhueebricpXG4gICAgQGRlc2NyaXB0aW9uKCfmiZPlvIDmjIflrprot6/lvoTnmoQgQ29jb3MgQ3JlYXRvciDpobnnm67vvIzliJ3lp4vljJbpobnnm67njq/looPlubbliqDovb3pobnnm67phY3nva7jgILpobnnm67ot6/lvoTlv4XpobvmmK/nu53lr7not6/lvoTvvIzmjIflkJHljIXlkKsgcHJvamVjdC5qc29uIOeahOmhueebruagueebruW9leOAguaIkOWKn+aJk+W8gOWQjuWPr+S7pei/m+ihjOWQjue7reeahOi1hOa6kOeuoeeQhuOAgeaehOW7uuetieaTjeS9nOOAgicpXG4gICAgQHJlc3VsdCh6LmJvb2xlYW4oKS5kZXNjcmliZSgn6aG555uu5omT5byA57uT5p6c77yMdHJ1ZSDooajnpLrmiJDlip/vvIxmYWxzZSDooajnpLrlpLHotKUnKSlcbiAgICBhc3luYyBvcGVuKEBwYXJhbShTY2hlbWFQcm9qZWN0UGF0aCkgcHJvamVjdFBhdGg6IHN0cmluZyk6IFByb21pc2U8Q29tbW9uUmVzdWx0VHlwZTxib29sZWFuPj4ge1xuICAgICAgICBsZXQgY29kZTogSHR0cFN0YXR1c0NvZGUgPSBDT01NT05fU1RBVFVTLlNVQ0NFU1M7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICBjb25zdCB7IHByb2plY3RNYW5hZ2VyIH0gPSBhd2FpdCBpbXBvcnQoJy4uLy4uL2NvcmUvcHJvamVjdC1tYW5hZ2VyJyk7XG4gICAgICAgICAgICBhd2FpdCBwcm9qZWN0TWFuYWdlci5vcGVuKHByb2plY3RQYXRoKTtcbiAgICAgICAgfSBjYXRjaCAoZSkge1xuICAgICAgICAgICAgY29kZSA9IENPTU1PTl9TVEFUVVMuRkFJTDtcbiAgICAgICAgICAgIGNvbnNvbGUuZXJyb3IoJ29wZW4gcHJvamVjdCBmYWlsOicsIGUgaW5zdGFuY2VvZiBFcnJvciA/IGUubWVzc2FnZSA6IFN0cmluZyhlKSArICcgcGF0aDogJyArIHByb2plY3RQYXRoKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiB7XG4gICAgICAgICAgICBjb2RlOiBjb2RlLFxuICAgICAgICAgICAgZGF0YTogY29kZSA9PT0gQ09NTU9OX1NUQVRVUy5TVUNDRVNTXG4gICAgICAgIH07XG4gICAgfVxuXG4gICAgLy90b2RvOiDlrp7njrDlhbPpl63pobnnm67nmoTlip/og73vvIznm67liY3lkK/liqggbWNwIOS8mum7mOiupOaJk+W8gOmhueebrlxuICAgIC8vIEB0b29sKCdwcm9qZWN0LWNsb3NlJylcbiAgICBAdGl0bGUoJ+WFs+mXreW9k+WJjSBDb2NvcyBDcmVhdG9yIOmhueebricpXG4gICAgQGRlc2NyaXB0aW9uKCflhbPpl63lvZPliY3miZPlvIDnmoQgQ29jb3MgQ3JlYXRvciDpobnnm67vvIzmuIXnkIbpobnnm67nm7jlhbPnmoTlhoXlrZjnirbmgIHlkozotYTmupDjgILlhbPpl63lkI7pnIDopoHph43mlrDmiZPlvIDpobnnm67miY3og73ov5vooYzlkI7nu63mk43kvZzjgILlu7rorq7lnKjlrozmiJDmiYDmnInpobnnm67mk43kvZzlkI7osIPnlKjmraTmlrnms5Xph4rmlL7otYTmupDjgIInKVxuICAgIEByZXN1bHQoei5ib29sZWFuKCkuZGVzY3JpYmUoJ+mhueebruWFs+mXree7k+aenO+8jHRydWUg6KGo56S65oiQ5Yqf77yMZmFsc2Ug6KGo56S65aSx6LSlJykpXG4gICAgYXN5bmMgY2xvc2UoKSB7XG4gICAgICAgIGxldCBjb2RlOiBIdHRwU3RhdHVzQ29kZSA9IENPTU1PTl9TVEFUVVMuU1VDQ0VTUztcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGNvbnN0IHsgcHJvamVjdE1hbmFnZXIgfSA9IGF3YWl0IGltcG9ydCgnLi4vLi4vY29yZS9wcm9qZWN0LW1hbmFnZXInKTtcbiAgICAgICAgICAgIGF3YWl0IHByb2plY3RNYW5hZ2VyLmNsb3NlKCk7XG4gICAgICAgIH0gY2F0Y2ggKGUpIHtcbiAgICAgICAgICAgIGNvZGUgPSBDT01NT05fU1RBVFVTLkZBSUw7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKCdjbG9zZSBwcm9qZWN0IGZhaWw6JywgZSBpbnN0YW5jZW9mIEVycm9yID8gZS5tZXNzYWdlIDogU3RyaW5nKGUpKTtcbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiB7XG4gICAgICAgICAgICBjb2RlOiBjb2RlLFxuICAgICAgICAgICAgZGF0YTogY29kZSA9PT0gQ09NTU9OX1NUQVRVUy5TVUNDRVNTXG4gICAgICAgIH07XG4gICAgfVxufVxuIl19