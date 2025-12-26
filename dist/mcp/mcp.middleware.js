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
exports.McpMiddleware = void 0;
const mcp_js_1 = require("@modelcontextprotocol/sdk/server/mcp.js");
const streamableHttp_js_1 = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const decorator_1 = require("../api/decorator/decorator");
const zod_1 = require("zod");
const pkgJson = __importStar(require("../../package.json"));
const path_1 = require("path");
const resources_1 = require("./resources");
const schema_base_1 = require("../api/base/schema-base");
const strip_ansi_1 = __importDefault(require("strip-ansi"));
const zod_to_json_schema_1 = require("zod-to-json-schema");
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
class McpMiddleware {
    server;
    resourceManager;
    constructor() {
        // 创建 MCP server
        this.server = new mcp_js_1.McpServer({
            name: 'cocos-cli-mcp-server',
            version: pkgJson.version || '0.0.0',
        }, {
            capabilities: {
                resources: {
                    subscribe: true,
                    listChanged: true,
                    templates: false
                },
                tools: {},
                // 日志能力（调试用）
                logging: {},
            }
        });
        // 初始化资源管理器
        const docsPath = (0, path_1.join)(__dirname, '../../docs');
        this.resourceManager = new resources_1.ResourceManager(docsPath);
        // 注册资源和工具
        this.registerDecoratorTools();
        this.registerResourcesList();
    }
    registerResourcesList() {
        // 使用资源管理器加载所有资源
        const resources = this.resourceManager.loadAllResources();
        // 批量注册资源
        resources.forEach((resource) => {
            this.server.resource(resource.name, resource.uri, {
                title: resource.title,
                mimeType: resource.mimeType
            }, async (_uri, extra) => {
                // 根据客户端地区选择语言
                const preferredLanguage = this.resourceManager.detectClientLanguage(extra);
                // 动态读取文件内容
                const textContent = this.resourceManager.readFileContent(resource, preferredLanguage);
                return {
                    contents: [{
                            uri: resource.uri,
                            text: textContent,
                            mimeType: resource.mimeType
                        }]
                };
            });
        });
    }
    /**
     * 注册 mcp tools
     */
    registerDecoratorTools() {
        console.log('[MCP Debug] toolRegistry keys:', Array.from(decorator_1.toolRegistry.keys()));
        Array.from(decorator_1.toolRegistry.entries()).forEach(([toolName, { target, meta }]) => {
            try {
                // --- 步骤 A: 构建 Zod Shape ---
                const inputSchemaFields = {};
                meta.paramSchemas
                    .sort((a, b) => a.index - b.index)
                    .forEach(param => {
                    if (param.name) {
                        inputSchemaFields[param.name] = param.schema;
                    }
                });
                // --- 步骤 B: 注册工具 ---
                // 使用 this.server.tool 注册，传入 Zod Shape 以便 SDK 进行验证
                this.server.tool(toolName, meta.description || `Tool: ${toolName}`, inputSchemaFields, async (args) => {
                    // args 已经是验证过的参数对象
                    try {
                        // 这里的 prepareMethodArguments 主要是为了按顺序排列参数给 apply 使用
                        // 注意：args 是对象，prepareMethodArguments 需要处理对象
                        const methodArgs = this.prepareMethodArguments(meta, args);
                        const result = await this.callToolMethod(target, meta, methodArgs);
                        const formattedResult = this.formatToolResult(meta, result);
                        let structuredContent;
                        if (meta.returnSchema) {
                            try {
                                const validatedResult = meta.returnSchema.parse(result);
                                structuredContent = { result: validatedResult };
                            }
                            catch {
                                structuredContent = { result: result };
                            }
                        }
                        else {
                            structuredContent = { result: result };
                        }
                        console.debug(`call ${toolName} with args:${methodArgs.toString()} result: ${formattedResult}`);
                        return {
                            content: [{ type: 'text', text: formattedResult }],
                            structuredContent: structuredContent
                        };
                    }
                    catch (error) {
                        const errorMessage = error instanceof Error ? error.message : String(error);
                        const errorStack = error instanceof Error ? error.stack : undefined;
                        let detailedReason = `Tool execution failed (${toolName}): ${errorMessage}`;
                        if (errorStack && process.env.NODE_ENV === 'development') {
                            detailedReason += `\n\nStack trace:\n${errorStack}`;
                        }
                        detailedReason += `\n\nParameters passed:\n${JSON.stringify(args, null, 2)}`;
                        console.error(`[MCP] ${detailedReason}`);
                        const errorResult = {
                            code: schema_base_1.HTTP_STATUS.INTERNAL_SERVER_ERROR,
                            data: undefined,
                            reason: detailedReason,
                        };
                        const formattedResult = JSON.stringify({ result: errorResult }, null, 2);
                        return {
                            content: [{ type: 'text', text: formattedResult }],
                            structuredContent: { result: errorResult },
                            isError: true
                        };
                    }
                });
            }
            catch (error) {
                console.error(`Failed to register tool ${toolName}:`, error);
            }
        });
        // --- 步骤 C: 覆盖 tools/list 处理程序 ---
        // 为了支持 Gemini (不支持 $ref)，我们需要手动生成并返回 Gemini 兼容的 JSON Schema
        this.server.server.setRequestHandler(types_js_1.ListToolsRequestSchema, async () => {
            const tools = Array.from(decorator_1.toolRegistry.entries()).map(([toolName, { meta }]) => {
                const inputSchemaFields = {};
                meta.paramSchemas
                    .sort((a, b) => a.index - b.index)
                    .forEach(param => {
                    if (param.name) {
                        inputSchemaFields[param.name] = param.schema;
                    }
                });
                const fullInputZodSchema = zod_1.z.object(inputSchemaFields);
                const geminiInputSchema = this.zodToJSONSchema7(fullInputZodSchema);
                // 构建输出 schema
                const outputSchemaFields = meta.returnSchema ? { result: meta.returnSchema } : { result: zod_1.z.any() };
                const fullOutputZodSchema = zod_1.z.object(outputSchemaFields);
                const geminiOutputSchema = this.zodToJSONSchema7(fullOutputZodSchema);
                return {
                    name: toolName,
                    title: meta.title || toolName,
                    description: meta.description || `Tool: ${toolName}`,
                    inputSchema: geminiInputSchema,
                    outputSchema: geminiOutputSchema
                };
            });
            return { tools };
        });
    }
    /**
     * 准备方法参数
     */
    prepareMethodArguments(meta, args) {
        if (!meta.paramSchemas || meta.paramSchemas.length === 0) {
            return [];
        }
        const methodArgs = [];
        const sortedParams = meta.paramSchemas.sort((a, b) => a.index - b.index);
        for (const param of sortedParams) {
            const paramName = param.name || `param${param.index}`;
            const value = args[paramName];
            try {
                // 使用 Zod schema 验证和转换参数
                const validatedValue = param.schema.parse(value);
                methodArgs[param.index] = validatedValue;
            }
            catch (error) {
                // 尝试处理 Gemini 传回的 string 类型数字 (针对 numeric enum)
                if (typeof value === 'string' && !isNaN(Number(value))) {
                    try {
                        const numValue = Number(value);
                        const validatedValue = param.schema.parse(numValue);
                        methodArgs[param.index] = validatedValue;
                        continue;
                    }
                    catch (innerError) {
                        // 忽略内部错误，继续抛出原始错误
                    }
                }
                console.error(`Parameter validation failed for ${paramName}:`, error);
                // 使用原始值
                methodArgs[param.index] = value;
            }
        }
        return methodArgs;
    }
    /**
     * 调用工具方法
     */
    async callToolMethod(target, meta, args) {
        // 获取或创建实例
        const instance = await this.getToolInstance(target);
        // 获取方法
        const method = instance[meta.methodName];
        if (typeof method !== 'function') {
            throw new Error(`Method ${String(meta.methodName)} not found on instance`);
        }
        // 调用方法
        return await method.apply(instance, args);
    }
    /**
     * 获取工具实例
     */
    async getToolInstance(target) {
        // 如果 target 已经是实例，直接返回
        if (typeof target === 'object' && target !== null) {
            return target;
        }
        throw new Error('Unable to create tool instance');
    }
    /**
     * 格式化工具结果
     */
    formatToolResult(meta, result) {
        // 构建符合 schema 的结果结构，用 result 字段包装
        if (meta.returnSchema) {
            // 验证结果是否符合预期的 schema
            try {
                if (result.reason) {
                    result.reason = (0, strip_ansi_1.default)(result.reason);
                }
                const validatedResult = meta.returnSchema.parse(result);
                return JSON.stringify({ result: validatedResult }, null, 2);
            }
            catch (error) {
                throw new Error(`Tool result validation failed: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
        return JSON.stringify({ result: result }, null, 2);
    }
    async handleMcpRequest(req, res) {
        try {
            // 为每个请求创建新的传输层以防止请求 ID 冲突
            const transport = new streamableHttp_js_1.StreamableHTTPServerTransport({
                sessionIdGenerator: undefined,
                enableJsonResponse: true
            });
            res.on('close', () => {
                transport.close();
            });
            await this.server.connect(transport);
            await transport.handleRequest(req, res, req.body);
        }
        catch (error) {
            console.error('MCP request handling error:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    }
    async handleSseRequest(req, res) {
        try {
            // 设置 SSE 响应头
            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Access-Control-Allow-Headers', 'Cache-Control');
            // 为 SSE 连接创建传输层
            const transport = new streamableHttp_js_1.StreamableHTTPServerTransport({
                sessionIdGenerator: undefined,
                enableJsonResponse: false // SSE 不需要 JSON 响应
            });
            // 处理连接关闭
            res.on('close', () => {
                transport.close();
            });
            req.on('close', () => {
                transport.close();
            });
            // 连接到 MCP 服务器
            await this.server.connect(transport);
            // 处理 SSE 请求
            await transport.handleRequest(req, res, req.body);
        }
        catch (error) {
            console.error('MCP SSE request handling error:', error);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Internal server error' });
            }
        }
    }
    getMiddlewareContribution() {
        return {
            get: [
                {
                    url: '/mcp',
                    handler: this.handleSseRequest.bind(this)
                }
            ],
            post: [
                {
                    url: '/mcp',
                    handler: this.handleMcpRequest.bind(this)
                }
            ]
        };
    }
    /**
     * 将 Zod Schema 转换为兼容性高的 jsonSchema7 格式
     */
    zodToJSONSchema7(zodObj) {
        return (0, zod_to_json_schema_1.zodToJsonSchema)(zodObj, {
            target: 'jsonSchema7',
            $refStrategy: 'none',
        });
    }
}
exports.McpMiddleware = McpMiddleware;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibWNwLm1pZGRsZXdhcmUuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi9zcmMvbWNwL21jcC5taWRkbGV3YXJlLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUVBLG9FQUFvRTtBQUNwRSwwRkFBbUc7QUFDbkcsMERBQTBEO0FBQzFELDZCQUF3QjtBQUN4Qiw0REFBOEM7QUFDOUMsK0JBQTRCO0FBQzVCLDJDQUE4QztBQUM5Qyx5REFBc0Q7QUFFdEQsNERBQW1DO0FBQ25DLDJEQUFxRDtBQUNyRCxpRUFBNEU7QUFDNUUsTUFBYSxhQUFhO0lBQ2QsTUFBTSxDQUFZO0lBQ2xCLGVBQWUsQ0FBa0I7SUFFekM7UUFDSSxnQkFBZ0I7UUFDaEIsSUFBSSxDQUFDLE1BQU0sR0FBRyxJQUFJLGtCQUFTLENBQUM7WUFDeEIsSUFBSSxFQUFFLHNCQUFzQjtZQUM1QixPQUFPLEVBQUUsT0FBTyxDQUFDLE9BQU8sSUFBSSxPQUFPO1NBQ3RDLEVBQUU7WUFDQyxZQUFZLEVBQUU7Z0JBQ1YsU0FBUyxFQUFFO29CQUNQLFNBQVMsRUFBRSxJQUFJO29CQUNmLFdBQVcsRUFBRSxJQUFJO29CQUNqQixTQUFTLEVBQUUsS0FBSztpQkFDbkI7Z0JBQ0QsS0FBSyxFQUFFLEVBQUU7Z0JBQ1QsWUFBWTtnQkFDWixPQUFPLEVBQUUsRUFBRTthQUNkO1NBQ0osQ0FBQyxDQUFDO1FBRUgsV0FBVztRQUNYLE1BQU0sUUFBUSxHQUFHLElBQUEsV0FBSSxFQUFDLFNBQVMsRUFBRSxZQUFZLENBQUMsQ0FBQztRQUMvQyxJQUFJLENBQUMsZUFBZSxHQUFHLElBQUksMkJBQWUsQ0FBQyxRQUFRLENBQUMsQ0FBQztRQUVyRCxVQUFVO1FBQ1YsSUFBSSxDQUFDLHNCQUFzQixFQUFFLENBQUM7UUFDOUIsSUFBSSxDQUFDLHFCQUFxQixFQUFFLENBQUM7SUFDakMsQ0FBQztJQUVPLHFCQUFxQjtRQUN6QixnQkFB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SjtBQTFWRCxzQ0EwVkMiLCJzb3VyY2VzQ29udGVudCI6WyJpbXBvcnQgdHlwZSB7IElNaWRkbGV3YXJlQ29udHJpYnV0aW9uIH0gZnJvbSAnLi4vc2VydmVyL2ludGVyZmFjZXMnO1xuaW1wb3J0IHsgUmVxdWVzdCwgUmVzcG9uc2UgfSBmcm9tICdleHByZXNzJztcbmltcG9ydCB7IE1jcFNlcnZlciB9IGZyb20gJ0Btb2RlbGNvbnRleHRwcm90b2NvbC9zZGsvc2VydmVyL21jcC5qcyc7XG5pbXBvcnQgeyBTdHJlYW1hYmxlSFRUUFNlcnZlclRyYW5zcG9ydCB9IGZyb20gJ0Btb2RlbGNvbnRleHRwcm90b2NvbC9zZGsvc2VydmVyL3N0cmVhbWFibGVIdHRwLmpzJztcbmltcG9ydCB7IHRvb2xSZWdpc3RyeSB9IGZyb20gJy4uL2FwaS9kZWNvcmF0b3IvZGVjb3JhdG9yJztcbmltcG9ydCB7IHogfSBmcm9tICd6b2QnO1xuaW1wb3J0ICogYXMgcGtnSnNvbiBmcm9tICcuLi8uLi9wYWNrYWdlLmpzb24nO1xuaW1wb3J0IHsgam9pbiB9IGZyb20gJ3BhdGgnO1xuaW1wb3J0IHsgUmVzb3VyY2VNYW5hZ2VyIH0gZnJvbSAnLi9yZXNvdXJjZXMnO1xuaW1wb3J0IHsgSFRUUF9TVEFUVVMgfSBmcm9tICcuLi9hcGkvYmFzZS9zY2hlbWEtYmFzZSc7XG5pbXBvcnQgdHlwZSB7IEh0dHBTdGF0dXNDb2RlIH0gZnJvbSAnLi4vYXBpL2Jhc2Uvc2NoZW1hLWJhc2UnO1xuaW1wb3J0IHN0cmlwQW5zaSBmcm9tICdzdHJpcC1hbnNpJztcbmltcG9ydCB7IHpvZFRvSnNvblNjaGVtYSB9IGZyb20gJ3pvZC10by1qc29uLXNjaGVtYSc7XG5pbXBvcnQgeyBMaXN0VG9vbHNSZXF1ZXN0U2NoZW1hIH0gZnJvbSAnQG1vZGVsY29udGV4dHByb3RvY29sL3Nkay90eXBlcy5qcyc7XG5leHBvcnQgY2xhc3MgTWNwTWlkZGxld2FyZSB7XG4gICAgcHJpdmF0ZSBzZXJ2ZXI6IE1jcFNlcnZlcjtcbiAgICBwcml2YXRlIHJlc291cmNlTWFuYWdlcjogUmVzb3VyY2VNYW5hZ2VyO1xuXG4gICAgY29uc3RydWN0b3IoKSB7XG4gICAgICAgIC8vIOWIm+W7uiBNQ1Agc2VydmVyXG4gICAgICAgIHRoaXMuc2VydmVyID0gbmV3IE1jcFNlcnZlcih7XG4gICAgICAgICAgICBuYW1lOiAnY29jb3MtY2xpLW1jcC1zZXJ2ZXInLFxuICAgICAgICAgICAgdmVyc2lvbjogcGtnSnNvbi52ZXJzaW9uIHx8ICcwLjAuMCcsXG4gICAgICAgIH0sIHtcbiAgICAgICAgICAgIGNhcGFiaWxpdGllczoge1xuICAgICAgICAgICAgICAgIHJlc291cmNlczoge1xuICAgICAgICAgICAgICAgICAgICBzdWJzY3JpYmU6IHRydWUsXG4gICAgICAgICAgICAgICAgICAgIGxpc3RDaGFuZ2VkOiB0cnVlLFxuICAgICAgICAgICAgICAgICAgICB0ZW1wbGF0ZXM6IGZhbHNlXG4gICAgICAgICAgICAgICAgfSxcbiAgICAgICAgICAgICAgICB0b29sczoge30sXG4gICAgICAgICAgICAgICAgLy8g5pel5b+X6IO95Yqb77yI6LCD6K+V55So77yJXG4gICAgICAgICAgICAgICAgbG9nZ2luZzoge30sXG4gICAgICAgICAgICB9XG4gICAgICAgIH0pO1xuXG4gICAgICAgIC8vIOWIneWni+WMlui1hOa6kOeuoeeQhuWZqFxuICAgICAgICBjb25zdCBkb2NzUGF0aCA9IGpvaW4oX19kaXJuYW1lLCAnLi4vLi4vZG9jcycpO1xuICAgICAgICB0aGlzLnJlc291cmNlTWFuYWdlciA9IG5ldyBSZXNvdXJjZU1hbmFnZXIoZG9jc1BhdGgpO1xuXG4gICAgICAgIC8vIOazqOWGjOi1hOa6kOWSjOW3peWFt1xuICAgICAgICB0aGlzLnJlZ2lzdGVyRGVjb3JhdG9yVG9vbHMoKTtcbiAgICAgICAgdGhpcy5yZWdpc3RlclJlc291cmNlc0xpc3QoKTtcbiAgICB9XG5cbiAgICBwcml2YXRlIHJlZ2lzdGVyUmVzb3VyY2VzTGlzdCgpIHtcbiAgICAgICAgLy8g5L2/55So6LWE5rqQ566h55CG5Zmo5Yqg6L295omA5pyJ6LWE5rqQXG4gICAgICAgIGNvbnN0IHJlc291cmNlcyA9IHRoaXMucmVzb3VyY2VNYW5hZ2VyLmxvYWRBbGxSZXNvdXJjZXMoKTtcblxuICAgICAgICAvLyDmibnph4/ms6jlhozotYTmupBcbiAgICAgICAgcmVzb3VyY2VzLmZvckVhY2goKHJlc291cmNlKSA9PiB7XG4gICAgICAgICAgICB0aGlzLnNlcnZlci5yZXNvdXJjZShyZXNvdXJjZS5uYW1lLCByZXNvdXJjZS51cmksIHtcbiAgICAgICAgICAgICAgICB0aXRsZTogcmVzb3VyY2UudGl0bGUsXG4gICAgICAgICAgICAgICAgbWltZVR5cGU6IHJlc291cmNlLm1pbWVUeXBlXG4gICAgICAgICAgICB9LCBhc3luYyAoX3VyaTogVVJMLCBleHRyYSkgPT4ge1xuICAgICAgICAgICAgICAgIC8vIOagueaNruWuouaIt+err+WcsOWMuumAieaLqeivreiogFxuICAgICAgICAgICAgICAgIGNvbnN0IHByZWZlcnJlZExhbmd1YWdlID0gdGhpcy5yZXNvdXJjZU1hbmFnZXIuZGV0ZWN0Q2xpZW50TGFuZ3VhZ2UoZXh0cmEpO1xuXG4gICAgICAgICAgICAgICAgLy8g5Yqo5oCB6K+75Y+W5paH5Lu25YaF5a65XG4gICAgICAgICAgICAgICAgY29uc3QgdGV4dENvbnRlbnQgPSB0aGlzLnJlc291cmNlTWFuYWdlci5yZWFkRmlsZUNvbnRlbnQocmVzb3VyY2UsIHByZWZlcnJlZExhbmd1YWdlKTtcblxuICAgICAgICAgICAgICAgIHJldHVybiB7XG4gICAgICAgICAgICAgICAgICAgIGNvbnRlbnRzOiBbe1xuICAgICAgICAgICAgICAgICAgICAgICAgdXJpOiByZXNvdXJjZS51cmksXG4gICAgICAgICAgICAgICAgICAgICAgICB0ZXh0OiB0ZXh0Q29udGVudCxcbiAgICAgICAgICAgICAgICAgICAgICAgIG1pbWVUeXBlOiByZXNvdXJjZS5taW1lVHlwZVxuICAgICAgICAgICAgICAgICAgICB9XVxuICAgICAgICAgICAgICAgIH07XG4gICAgICAgICAgICB9KTtcbiAgICAgICAgfSk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5rOo5YaMIG1jcCB0b29sc1xuICAgICAqL1xuICAgIHByaXZhdGUgcmVnaXN0ZXJEZWNvcmF0b3JUb29scygpIHtcbiAgICAgICAgQXJyYXkuZnJvbSh0b29sUmVnaXN0cnkuZW50cmllcygpKS5mb3JFYWNoKChbdG9vbE5hbWUsIHsgdGFyZ2V0LCBtZXRhIH1dKSA9PiB7XG4gICAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgICAgIC8vIC0tLSDmraXpqqQgQTog5p6E5bu6IFpvZCBTaGFwZSAtLS1cbiAgICAgICAgICAgICAgICBjb25zdCBpbnB1dFNjaGVtYUZpZWxkczogUmVjb3JkPHN0cmluZywgei5ab2RUeXBlQW55PiA9IHt9O1xuICAgICAgICAgICAgICAgIG1ldGEucGFyYW1TY2hlbWFzXG4gICAgICAgICAgICAgICAgICAgIC5zb3J0KChhLCBiKSA9PiBhLmluZGV4IC0gYi5pbmRleClcbiAgICAgICAgICAgICAgICAgICAgLmZvckVhY2gocGFyYW0gPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgaWYgKHBhcmFtLm5hbWUpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBpbnB1dFNjaGVtYUZpZWxkc1twYXJhbS5uYW1lXSA9IHBhcmFtLnNjaGVtYTtcbiAgICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgfSk7XG4gICAgICAgICAgICAgICAgXG4gICAgICAgICAgICAgICAgLy8gLS0tIOatpemqpCBCOiDms6jlhozlt6XlhbcgLS0tXG4gICAgICAgICAgICAgICAgLy8g5L2/55SoIHRoaXMuc2VydmVyLnRvb2wg5rOo5YaM77yM5Lyg5YWlIFpvZCBTaGFwZSDku6Xkvr8gU0RLIOi/m+ihjOmqjOivgVxuICAgICAgICAgICAgICAgIHRoaXMuc2VydmVyLnRvb2woXG4gICAgICAgICAgICAgICAgICAgIHRvb2xOYW1lLFxuICAgICAgICAgICAgICAgICAgICBtZXRhLmRlc2NyaXB0aW9uIHx8IGBUb29sOiAke3Rvb2xOYW1lfWAsXG4gICAgICAgICAgICAgICAgICAgIGlucHV0U2NoZW1hRmllbGRzLFxuICAgICAgICAgICAgICAgICAgICBhc3luYyAoYXJncykgPT4ge1xuICAgICAgICAgICAgICAgICAgICAgICAgLy8gYXJncyDlt7Lnu4/mmK/pqozor4Hov4fnmoTlj4LmlbDlr7nosaFcbiAgICAgICAgICAgICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgLy8g6L+Z6YeM55qEIHByZXBhcmVNZXRob2RBcmd1bWVudHMg5Li76KaB5piv5Li65LqG5oyJ6aG65bqP5o6S5YiX5Y+C5pWw57uZIGFwcGx5IOS9v+eUqFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIC8vIOazqOaEj++8mmFyZ3Mg5piv5a+56LGh77yMcHJlcGFyZU1ldGhvZEFyZ3VtZW50cyDpnIDopoHlpITnkIblr7nosaFcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBtZXRob2RBcmdzID0gdGhpcy5wcmVwYXJlTWV0aG9kQXJndW1lbnRzKG1ldGEsIGFyZ3MpO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IHRoaXMuY2FsbFRvb2xNZXRob2QodGFyZ2V0LCBtZXRhLCBtZXRob2RBcmdzKTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBmb3JtYXR0ZWRSZXN1bHQgPSB0aGlzLmZvcm1hdFRvb2xSZXN1bHQobWV0YSwgcmVzdWx0KTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBsZXQgc3RydWN0dXJlZENvbnRlbnQ6IGFueTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICBpZiAobWV0YS5yZXR1cm5TY2hlbWEpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IHZhbGlkYXRlZFJlc3VsdCA9IG1ldGEucmV0dXJuU2NoZW1hLnBhcnNlKHJlc3VsdCk7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBzdHJ1Y3R1cmVkQ29udGVudCA9IHsgcmVzdWx0OiB2YWxpZGF0ZWRSZXN1bHQgfTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBzdHJ1Y3R1cmVkQ29udGVudCA9IHsgcmVzdWx0OiByZXN1bHQgfTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIHN0cnVjdHVyZWRDb250ZW50ID0geyByZXN1bHQ6IHJlc3VsdCB9O1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgY29uc29sZS5kZWJ1ZyhgY2FsbCAke3Rvb2xOYW1lfSB3aXRoIGFyZ3M6JHttZXRob2RBcmdzLnRvU3RyaW5nKCl9IHJlc3VsdDogJHtmb3JtYXR0ZWRSZXN1bHR9YCk7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgIHJldHVybiB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIGNvbnRlbnQ6IFt7IHR5cGU6ICd0ZXh0JyBhcyBjb25zdCwgdGV4dDogZm9ybWF0dGVkUmVzdWx0IH1dLFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBzdHJ1Y3R1cmVkQ29udGVudDogc3RydWN0dXJlZENvbnRlbnRcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgfTtcblxuICAgICAgICAgICAgICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgZXJyb3JNZXNzYWdlID0gZXJyb3IgaW5zdGFuY2VvZiBFcnJvciA/IGVycm9yLm1lc3NhZ2UgOiBTdHJpbmcoZXJyb3IpO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgICBjb25zdCBlcnJvclN0YWNrID0gZXJyb3IgaW5zdGFuY2VvZiBFcnJvciA/IGVycm9yLnN0YWNrIDogdW5kZWZpbmVkO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgICBcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgbGV0IGRldGFpbGVkUmVhc29uID0gYFRvb2wgZXhlY3V0aW9uIGZhaWxlZCAoJHt0b29sTmFtZX0pOiAke2Vycm9yTWVzc2FnZX1gO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgICBpZiAoZXJyb3JTdGFjayAmJiBwcm9jZXNzLmVudi5OT0RFX0VOViA9PT0gJ2RldmVsb3BtZW50Jykge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgZGV0YWlsZWRSZWFzb24gKz0gYFxcblxcblN0YWNrIHRyYWNlOlxcbiR7ZXJyb3JTdGFja31gO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgIGRldGFpbGVkUmVhc29uICs9IGBcXG5cXG5QYXJhbWV0ZXJzIHBhc3NlZDpcXG4ke0pTT04uc3RyaW5naWZ5KGFyZ3MsIG51bGwsIDIpfWA7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgIFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICBjb25zb2xlLmVycm9yKGBbTUNQXSAke2RldGFpbGVkUmVhc29ufWApO1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgICBcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgY29uc3QgZXJyb3JSZXN1bHQ6IHsgY29kZTogSHR0cFN0YXR1c0NvZGU7IGRhdGE/OiBhbnk7IHJlYXNvbj86IHN0cmluZyB9ID0ge1xuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgY29kZTogSFRUUF9TVEFUVVMuSU5URVJOQUxfU0VSVkVSX0VSUk9SLFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgZGF0YTogdW5kZWZpbmVkLFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgcmVhc29uOiBkZXRhaWxlZFJlYXNvbixcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgfTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgXG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IGZvcm1hdHRlZFJlc3VsdCA9IEpTT04uc3RyaW5naWZ5KHsgcmVzdWx0OiBlcnJvclJlc3VsdCB9LCBudWxsLCAyKTtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIGNvbnRlbnQ6IFt7IHR5cGU6ICd0ZXh0JyBhcyBjb25zdCwgdGV4dDogZm9ybWF0dGVkUmVzdWx0IH1dLFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgc3RydWN0dXJlZENvbnRlbnQ6IHsgcmVzdWx0OiBlcnJvclJlc3VsdCB9LFxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgaXNFcnJvcjogdHJ1ZVxuICAgICAgICAgICAgICAgICAgICAgICAgICAgICB9O1xuICAgICAgICAgICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcihgRmFpbGVkIHRvIHJlZ2lzdGVyIHRvb2wgJHt0b29sTmFtZX06YCwgZXJyb3IpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9KTtcblxuICAgICAgICAvLyAtLS0g5q2l6aqkIEM6IOimhuebliB0b29scy9saXN0IOWkhOeQhueoi+W6jyAtLS1cbiAgICAgICAgLy8g5Li65LqG5pSv5oyBIEdlbWluaSAo5LiN5pSv5oyBICRyZWYp77yM5oiR5Lus6ZyA6KaB5omL5Yqo55Sf5oiQ5bm26L+U5ZueIEdlbWluaSDlhbzlrrnnmoQgSlNPTiBTY2hlbWFcbiAgICAgICAgdGhpcy5zZXJ2ZXIuc2VydmVyLnNldFJlcXVlc3RIYW5kbGVyKExpc3RUb29sc1JlcXVlc3RTY2hlbWEsIGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgIGNvbnN0IHRvb2xzID0gQXJyYXkuZnJvbSh0b29sUmVnaXN0cnkuZW50cmllcygpKS5tYXAoKFt0b29sTmFtZSwgeyBtZXRhIH1dKSA9PiB7XG4gICAgICAgICAgICAgICAgY29uc3QgaW5wdXRTY2hlbWFGaWVsZHM6IFJlY29yZDxzdHJpbmcsIHouWm9kVHlwZUFueT4gPSB7fTtcbiAgICAgICAgICAgICAgICBtZXRhLnBhcmFtU2NoZW1hc1xuICAgICAgICAgICAgICAgICAgICAuc29ydCgoYSwgYikgPT4gYS5pbmRleCAtIGIuaW5kZXgpXG4gICAgICAgICAgICAgICAgICAgIC5mb3JFYWNoKHBhcmFtID0+IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGlmIChwYXJhbS5uYW1lKSB7XG4gICAgICAgICAgICAgICAgICAgICAgICAgICAgaW5wdXRTY2hlbWFGaWVsZHNbcGFyYW0ubmFtZV0gPSBwYXJhbS5zY2hlbWE7XG4gICAgICAgICAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgICAgIH0pO1xuICAgICAgICAgICAgICAgIFxuICAgICAgICAgICAgICAgIGNvbnN0IGZ1bGxJbnB1dFpvZFNjaGVtYSA9IHoub2JqZWN0KGlucHV0U2NoZW1hRmllbGRzKTtcbiAgICAgICAgICAgICAgICBjb25zdCBnZW1pbmlJbnB1dFNjaGVtYSA9IHRoaXMuem9kVG9KU09OU2NoZW1hNyhmdWxsSW5wdXRab2RTY2hlbWEpO1xuXG4gICAgICAgICAgICAgICAgLy8g5p6E5bu66L6T5Ye6IHNjaGVtYVxuICAgICAgICAgICAgICAgIGNvbnN0IG91dHB1dFNjaGVtYUZpZWxkcyA9IG1ldGEucmV0dXJuU2NoZW1hID8geyByZXN1bHQ6IG1ldGEucmV0dXJuU2NoZW1hIH0gOiB7IHJlc3VsdDogei5hbnkoKSB9O1xuICAgICAgICAgICAgICAgIGNvbnN0IGZ1bGxPdXRwdXRab2RTY2hlbWEgPSB6Lm9iamVjdChvdXRwdXRTY2hlbWFGaWVsZHMpO1xuICAgICAgICAgICAgICAgIGNvbnN0IGdlbWluaU91dHB1dFNjaGVtYSA9IHRoaXMuem9kVG9KU09OU2NoZW1hNyhmdWxsT3V0cHV0Wm9kU2NoZW1hKTtcblxuICAgICAgICAgICAgICAgIHJldHVybiB7XG4gICAgICAgICAgICAgICAgICAgIG5hbWU6IHRvb2xOYW1lLFxuICAgICAgICAgICAgICAgICAgICB0aXRsZTogbWV0YS50aXRsZSB8fCB0b29sTmFtZSxcbiAgICAgICAgICAgICAgICAgICAgZGVzY3JpcHRpb246IG1ldGEuZGVzY3JpcHRpb24gfHwgYFRvb2w6ICR7dG9vbE5hbWV9YCxcbiAgICAgICAgICAgICAgICAgICAgaW5wdXRTY2hlbWE6IGdlbWluaUlucHV0U2NoZW1hLFxuICAgICAgICAgICAgICAgICAgICBvdXRwdXRTY2hlbWE6IGdlbWluaU91dHB1dFNjaGVtYVxuICAgICAgICAgICAgICAgIH07XG4gICAgICAgICAgICB9KTtcblxuICAgICAgICAgICAgcmV0dXJuIHsgdG9vbHMgfTtcbiAgICAgICAgfSk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5YeG5aSH5pa55rOV5Y+C5pWwXG4gICAgICovXG4gICAgcHJpdmF0ZSBwcmVwYXJlTWV0aG9kQXJndW1lbnRzKG1ldGE6IGFueSwgYXJnczogYW55KTogYW55W10ge1xuICAgICAgICBpZiAoIW1ldGEucGFyYW1TY2hlbWFzIHx8IG1ldGEucGFyYW1TY2hlbWFzLmxlbmd0aCA9PT0gMCkge1xuICAgICAgICAgICAgcmV0dXJuIFtdO1xuICAgICAgICB9XG5cbiAgICAgICAgY29uc3QgbWV0aG9kQXJnczogYW55W10gPSBbXTtcbiAgICAgICAgY29uc3Qgc29ydGVkUGFyYW1zID0gbWV0YS5wYXJhbVNjaGVtYXMuc29ydCgoYTogYW55LCBiOiBhbnkpID0+IGEuaW5kZXggLSBiLmluZGV4KTtcblxuICAgICAgICBmb3IgKGNvbnN0IHBhcmFtIG9mIHNvcnRlZFBhcmFtcykge1xuICAgICAgICAgICAgY29uc3QgcGFyYW1OYW1lID0gcGFyYW0ubmFtZSB8fCBgcGFyYW0ke3BhcmFtLmluZGV4fWA7XG4gICAgICAgICAgICBjb25zdCB2YWx1ZSA9IGFyZ3NbcGFyYW1OYW1lXTtcblxuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAvLyDkvb/nlKggWm9kIHNjaGVtYSDpqozor4HlkozovazmjaLlj4LmlbBcbiAgICAgICAgICAgICAgICBjb25zdCB2YWxpZGF0ZWRWYWx1ZSA9IHBhcmFtLnNjaGVtYS5wYXJzZSh2YWx1ZSk7XG4gICAgICAgICAgICAgICAgbWV0aG9kQXJnc1twYXJhbS5pbmRleF0gPSB2YWxpZGF0ZWRWYWx1ZTtcbiAgICAgICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICAgICAgLy8g5bCd6K+V5aSE55CGIEdlbWluaSDkvKDlm57nmoQgc3RyaW5nIOexu+Wei+aVsOWtlyAo6ZKI5a+5IG51bWVyaWMgZW51bSlcbiAgICAgICAgICAgICAgICBpZiAodHlwZW9mIHZhbHVlID09PSAnc3RyaW5nJyAmJiAhaXNOYU4oTnVtYmVyKHZhbHVlKSkpIHtcbiAgICAgICAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IG51bVZhbHVlID0gTnVtYmVyKHZhbHVlKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIGNvbnN0IHZhbGlkYXRlZFZhbHVlID0gcGFyYW0uc2NoZW1hLnBhcnNlKG51bVZhbHVlKTtcbiAgICAgICAgICAgICAgICAgICAgICAgIG1ldGhvZEFyZ3NbcGFyYW0uaW5kZXhdID0gdmFsaWRhdGVkVmFsdWU7XG4gICAgICAgICAgICAgICAgICAgICAgICBjb250aW51ZTtcbiAgICAgICAgICAgICAgICAgICAgfSBjYXRjaCAoaW5uZXJFcnJvcikge1xuICAgICAgICAgICAgICAgICAgICAgICAgLy8g5b+955Wl5YaF6YOo6ZSZ6K+v77yM57un57ut5oqb5Ye65Y6f5aeL6ZSZ6K+vXG4gICAgICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICAgICAgXG4gICAgICAgICAgICAgICAgY29uc29sZS5lcnJvcihgUGFyYW1ldGVyIHZhbGlkYXRpb24gZmFpbGVkIGZvciAke3BhcmFtTmFtZX06YCwgZXJyb3IpO1xuICAgICAgICAgICAgICAgIC8vIOS9v+eUqOWOn+Wni+WAvFxuICAgICAgICAgICAgICAgIG1ldGhvZEFyZ3NbcGFyYW0uaW5kZXhdID0gdmFsdWU7XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gbWV0aG9kQXJncztcbiAgICB9XG5cbiAgICAvKipcbiAgICAgKiDosIPnlKjlt6Xlhbfmlrnms5VcbiAgICAgKi9cbiAgICBwcml2YXRlIGFzeW5jIGNhbGxUb29sTWV0aG9kKHRhcmdldDogYW55LCBtZXRhOiBhbnksIGFyZ3M6IGFueVtdKTogUHJvbWlzZTxhbnk+IHtcbiAgICAgICAgLy8g6I635Y+W5oiW5Yib5bu65a6e5L6LXG4gICAgICAgIGNvbnN0IGluc3RhbmNlID0gYXdhaXQgdGhpcy5nZXRUb29sSW5zdGFuY2UodGFyZ2V0KTtcblxuICAgICAgICAvLyDojrflj5bmlrnms5VcbiAgICAgICAgY29uc3QgbWV0aG9kID0gaW5zdGFuY2VbbWV0YS5tZXRob2ROYW1lXTtcbiAgICAgICAgaWYgKHR5cGVvZiBtZXRob2QgIT09ICdmdW5jdGlvbicpIHtcbiAgICAgICAgICAgIHRocm93IG5ldyBFcnJvcihgTWV0aG9kICR7U3RyaW5nKG1ldGEubWV0aG9kTmFtZSl9IG5vdCBmb3VuZCBvbiBpbnN0YW5jZWApO1xuICAgICAgICB9XG5cbiAgICAgICAgLy8g6LCD55So5pa55rOVXG4gICAgICAgIHJldHVybiBhd2FpdCBtZXRob2QuYXBwbHkoaW5zdGFuY2UsIGFyZ3MpO1xuICAgIH1cblxuICAgIC8qKlxuICAgICAqIOiOt+WPluW3peWFt+WunuS+i1xuICAgICAqL1xuICAgIHByaXZhdGUgYXN5bmMgZ2V0VG9vbEluc3RhbmNlKHRhcmdldDogYW55KTogUHJvbWlzZTxhbnk+IHtcbiAgICAgICAgLy8g5aaC5p6cIHRhcmdldCDlt7Lnu4/mmK/lrp7kvovvvIznm7TmjqXov5Tlm55cbiAgICAgICAgaWYgKHR5cGVvZiB0YXJnZXQgPT09ICdvYmplY3QnICYmIHRhcmdldCAhPT0gbnVsbCkge1xuICAgICAgICAgICAgcmV0dXJuIHRhcmdldDtcbiAgICAgICAgfVxuXG4gICAgICAgIHRocm93IG5ldyBFcnJvcignVW5hYmxlIHRvIGNyZWF0ZSB0b29sIGluc3RhbmNlJyk7XG4gICAgfVxuXG4gICAgLyoqXG4gICAgICog5qC85byP5YyW5bel5YW357uT5p6cXG4gICAgICovXG4gICAgcHJpdmF0ZSBmb3JtYXRUb29sUmVzdWx0KG1ldGE6IGFueSwgcmVzdWx0OiBhbnkpOiBzdHJpbmcge1xuICAgICAgICAvLyDmnoTlu7rnrKblkIggc2NoZW1hIOeahOe7k+aenOe7k+aehO+8jOeUqCByZXN1bHQg5a2X5q615YyF6KOFXG4gICAgICAgIGlmIChtZXRhLnJldHVyblNjaGVtYSkge1xuICAgICAgICAgICAgLy8g6aqM6K+B57uT5p6c5piv5ZCm56ym5ZCI6aKE5pyf55qEIHNjaGVtYVxuICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBpZiAocmVzdWx0LnJlYXNvbikge1xuICAgICAgICAgICAgICAgICAgICByZXN1bHQucmVhc29uID0gc3RyaXBBbnNpKHJlc3VsdC5yZWFzb24pO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBjb25zdCB2YWxpZGF0ZWRSZXN1bHQgPSBtZXRhLnJldHVyblNjaGVtYS5wYXJzZShyZXN1bHQpO1xuICAgICAgICAgICAgICAgIHJldHVybiBKU09OLnN0cmluZ2lmeSh7IHJlc3VsdDogdmFsaWRhdGVkUmVzdWx0IH0sIG51bGwsIDIpO1xuICAgICAgICAgICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgICAgICAgICAgICB0aHJvdyBuZXcgRXJyb3IoYFRvb2wgcmVzdWx0IHZhbGlkYXRpb24gZmFpbGVkOiAke2Vycm9yIGluc3RhbmNlb2YgRXJyb3IgPyBlcnJvci5tZXNzYWdlIDogU3RyaW5nKGVycm9yKX1gKTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIHJldHVybiBKU09OLnN0cmluZ2lmeSh7IHJlc3VsdDogcmVzdWx0IH0sIG51bGwsIDIpO1xuICAgIH1cblxuICAgIHByaXZhdGUgYXN5bmMgaGFuZGxlTWNwUmVxdWVzdChyZXE6IFJlcXVlc3QsIHJlczogUmVzcG9uc2UpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIC8vIOS4uuavj+S4quivt+axguWIm+W7uuaWsOeahOS8oOi+k+WxguS7pemYsuatouivt+axgiBJRCDlhrLnqoFcbiAgICAgICAgICAgIGNvbnN0IHRyYW5zcG9ydCA9IG5ldyBTdHJlYW1hYmxlSFRUUFNlcnZlclRyYW5zcG9ydCh7XG4gICAgICAgICAgICAgICAgc2Vzc2lvbklkR2VuZXJhdG9yOiB1bmRlZmluZWQsXG4gICAgICAgICAgICAgICAgZW5hYmxlSnNvblJlc3BvbnNlOiB0cnVlXG4gICAgICAgICAgICB9KTtcblxuICAgICAgICAgICAgcmVzLm9uKCdjbG9zZScsICgpID0+IHtcbiAgICAgICAgICAgICAgICB0cmFuc3BvcnQuY2xvc2UoKTtcbiAgICAgICAgICAgIH0pO1xuXG4gICAgICAgICAgICBhd2FpdCB0aGlzLnNlcnZlci5jb25uZWN0KHRyYW5zcG9ydCk7XG4gICAgICAgICAgICBhd2FpdCB0cmFuc3BvcnQuaGFuZGxlUmVxdWVzdChyZXEsIHJlcywgcmVxLmJvZHkpO1xuICAgICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICAgICAgY29uc29sZS5lcnJvcignTUNQIHJlcXVlc3QgaGFuZGxpbmcgZXJyb3I6JywgZXJyb3IpO1xuICAgICAgICAgICAgcmVzLnN0YXR1cyg1MDApLmpzb24oeyBlcnJvcjogJ0ludGVybmFsIHNlcnZlciBlcnJvcicgfSk7XG4gICAgICAgIH1cbiAgICB9XG5cbiAgICBwcml2YXRlIGFzeW5jIGhhbmRsZVNzZVJlcXVlc3QocmVxOiBSZXF1ZXN0LCByZXM6IFJlc3BvbnNlKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgICAvLyDorr7nva4gU1NFIOWTjeW6lOWktFxuICAgICAgICAgICAgcmVzLnNldEhlYWRlcignQ29udGVudC1UeXBlJywgJ3RleHQvZXZlbnQtc3RyZWFtJyk7XG4gICAgICAgICAgICByZXMuc2V0SGVhZGVyKCdDYWNoZS1Db250cm9sJywgJ25vLWNhY2hlJyk7XG4gICAgICAgICAgICByZXMuc2V0SGVhZGVyKCdDb25uZWN0aW9uJywgJ2tlZXAtYWxpdmUnKTtcbiAgICAgICAgICAgIHJlcy5zZXRIZWFkZXIoJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbicsICcqJyk7XG4gICAgICAgICAgICByZXMuc2V0SGVhZGVyKCdBY2Nlc3MtQ29udHJvbC1BbGxvdy1IZWFkZXJzJywgJ0NhY2hlLUNvbnRyb2wnKTtcblxuICAgICAgICAgICAgLy8g5Li6IFNTRSDov57mjqXliJvlu7rkvKDovpPlsYJcbiAgICAgICAgICAgIGNvbnN0IHRyYW5zcG9ydCA9IG5ldyBTdHJlYW1hYmxlSFRUUFNlcnZlclRyYW5zcG9ydCh7XG4gICAgICAgICAgICAgICAgc2Vzc2lvbklkR2VuZXJhdG9yOiB1bmRlZmluZWQsXG4gICAgICAgICAgICAgICAgZW5hYmxlSnNvblJlc3BvbnNlOiBmYWxzZSAvLyBTU0Ug5LiN6ZyA6KaBIEpTT04g5ZON5bqUXG4gICAgICAgICAgICB9KTtcblxuICAgICAgICAgICAgLy8g5aSE55CG6L+e5o6l5YWz6ZetXG4gICAgICAgICAgICByZXMub24oJ2Nsb3NlJywgKCkgPT4ge1xuICAgICAgICAgICAgICAgIHRyYW5zcG9ydC5jbG9zZSgpO1xuICAgICAgICAgICAgfSk7XG5cbiAgICAgICAgICAgIHJlcS5vbignY2xvc2UnLCAoKSA9PiB7XG4gICAgICAgICAgICAgICAgdHJhbnNwb3J0LmNsb3NlKCk7XG4gICAgICAgICAgICB9KTtcblxuICAgICAgICAgICAgLy8g6L+e5o6l5YiwIE1DUCDmnI3liqHlmahcbiAgICAgICAgICAgIGF3YWl0IHRoaXMuc2VydmVyLmNvbm5lY3QodHJhbnNwb3J0KTtcbiAgICAgICAgICAgIFxuICAgICAgICAgICAgLy8g5aSE55CGIFNTRSDor7fmsYJcbiAgICAgICAgICAgIGF3YWl0IHRyYW5zcG9ydC5oYW5kbGVSZXF1ZXN0KHJlcSwgcmVzLCByZXEuYm9keSk7XG4gICAgICAgIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgICAgICAgICBjb25zb2xlLmVycm9yKCdNQ1AgU1NFIHJlcXVlc3QgaGFuZGxpbmcgZXJyb3I6JywgZXJyb3IpO1xuICAgICAgICAgICAgaWYgKCFyZXMuaGVhZGVyc1NlbnQpIHtcbiAgICAgICAgICAgICAgICByZXMuc3RhdHVzKDUwMCkuanNvbih7IGVycm9yOiAnSW50ZXJuYWwgc2VydmVyIGVycm9yJyB9KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgIH1cblxuICAgIHB1YmxpYyBnZXRNaWRkbGV3YXJlQ29udHJpYnV0aW9uKCk6IElNaWRkbGV3YXJlQ29udHJpYnV0aW9uIHtcbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICAgIGdldDogW1xuICAgICAgICAgICAgICAgIHtcbiAgICAgICAgICAgICAgICAgICAgdXJsOiAnL21jcCcsXG4gICAgICAgICAgICAgICAgICAgIGhhbmRsZXI6IHRoaXMuaGFuZGxlU3NlUmVxdWVzdC5iaW5kKHRoaXMpXG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgXSxcbiAgICAgICAgICAgIHBvc3Q6IFtcbiAgICAgICAgICAgICAgICB7XG4gICAgICAgICAgICAgICAgICAgIHVybDogJy9tY3AnLFxuICAgICAgICAgICAgICAgICAgICBoYW5kbGVyOiB0aGlzLmhhbmRsZU1jcFJlcXVlc3QuYmluZCh0aGlzKVxuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIF1cbiAgICAgICAgfTtcbiAgICB9XG4gICAgLyoqXG4gICAgICog5bCGIFpvZCBTY2hlbWEg6L2s5o2i5Li65YW85a655oCn6auY55qEIGpzb25TY2hlbWE3IOagvOW8j1xuICAgICAqL1xuICAgIHByaXZhdGUgem9kVG9KU09OU2NoZW1hNyh6b2RPYmo6IHouWm9kVHlwZUFueSk6IGFueSB7XG4gICAgICAgIHJldHVybiB6b2RUb0pzb25TY2hlbWEoem9kT2JqLCB7XG4gICAgICAgICAgICB0YXJnZXQ6ICdqc29uU2NoZW1hNycsXG4gICAgICAgICAgICAkcmVmU3RyYXRlZ3k6ICdub25lJyxcbiAgICAgICAgfSkgYXMgYW55O1xuICAgIH1cbn1cbiJdfQ==