#!/usr/bin/env node
// factframe MCP server over stdio. Nothing but the protocol may be written to stdout.
import { startStdioServer } from '../src/mcp.js';

startStdioServer().catch((err) => {
  process.stderr.write(`factframe-mcp : ${err.message}\n`);
  process.exit(1);
});
