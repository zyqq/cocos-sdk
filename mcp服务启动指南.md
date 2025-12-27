

## 环境

node v20.x

## 新的 MCP 配置（无需指定项目路径）

```json
{
  "mcpServers": {
    "cocos-sdk": {
      "url": "http://localhost:9527/mcp",
      "timeout": 120000,
      "transportType": "streamable-http",
      "description": "Cocos Creator SDK MCP",
      "disabled": false
    }
  }
}
```

## 启动方式
### 方式 1：强制无项目模式（推荐）
```bash
/Users/echo/.nvm/versions/node/v20.14.0/bin/node ".../dist/mcp/stdio-server.js" --lite
```

后续通过project-open打开指定项目，之后便可用scene-query-current操作项目了

### 方式 2：自动识别项目
```bash
/Users/echo/.nvm/versions/node/v20.14.0/bin/node "/Users/echo/Library/Application Support/cocos-sdk/cocos-sdk-v0.0.1-alpha.7/dist/mcp/stdio-server.js"
```
- 自动搜索当前目录和常见位置的 Cocos 项目
- 找不到则进入无项目模式


### 方式 3：指定项目路径
```bash
/Users/echo/.nvm/versions/node/v20.14.0/bin/node ".../dist/mcp/stdio-server.js" "/path/to/cocos-project"
```



## 停止mcp服务方式

 杀掉mcp服务进程
 pkill -f "stdio-server.js"

## 指定项目路径操作

叫cocos-sdk mcp用 project-open 工具动态打开项目。
