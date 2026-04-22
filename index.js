import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOKEN_FILE = path.join(__dirname, ".tokens.json");
const BASE_URL = "https://api.toodledo.com/3";

// ─── Token management ──────────────────────────────────────────────────────

function loadTokens() {
  if (!fs.existsSync(TOKEN_FILE)) {
    throw new Error(
      "Token file not found. Run `node auth.js` first to authenticate."
    );
  }
  return JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8"));
}

function saveTokens(tokens) {
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2));
}

async function getAccessToken() {
  const tokens = loadTokens();
  const now = Math.floor(Date.now() / 1000);

  // Se l'access token è ancora valido (con 60s di margine), usalo
  if (tokens.access_token && tokens.expires_at && now < tokens.expires_at - 60) {
    return tokens.access_token;
  }

  // Altrimenti, rinnova con il refresh token
  const clientId = process.env.TOODLEDO_CLIENT_ID;
  const clientSecret = process.env.TOODLEDO_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("TOODLEDO_CLIENT_ID e TOODLEDO_CLIENT_SECRET devono essere impostati in .env");
  }

  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const res = await fetch(`${BASE_URL}/account/token.php`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${credentials}`,
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
    }),
  });

  const data = await res.json();
  if (data.error) throw new Error(`Token refresh failed: ${data.error}`);

  const updated = {
    ...tokens,
    access_token: data.access_token,
    refresh_token: data.refresh_token || tokens.refresh_token,
    expires_at: now + data.expires_in,
  };
  saveTokens(updated);
  return updated.access_token;
}

// ─── API helpers ───────────────────────────────────────────────────────────

async function apiGet(endpoint, params = {}) {
  const token = await getAccessToken();
  const url = new URL(`${BASE_URL}/${endpoint}`);
  url.searchParams.set("access_token", token);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  const res = await fetch(url.toString());
  const data = await res.json();
  if (Array.isArray(data) && data[0]?.errorCode) {
    throw new Error(`Toodledo error ${data[0].errorCode}: ${data[0].errorDesc}`);
  }
  return data;
}

async function apiPost(endpoint, body = {}) {
  const token = await getAccessToken();
  const res = await fetch(`${BASE_URL}/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ access_token: token, ...body }),
  });
  const data = await res.json();
  if (Array.isArray(data) && data[0]?.errorCode) {
    throw new Error(`Toodledo error ${data[0].errorCode}: ${data[0].errorDesc}`);
  }
  return data;
}

// ─── Tool definitions ──────────────────────────────────────────────────────

const TOOLS = [
  {
    name: "list_tasks",
    description:
      "List your Toodledo tasks. You can filter by completed/uncompleted and limit the number of results.",
    inputSchema: {
      type: "object",
      properties: {
        comp: {
          type: "number",
          description: "0 = only uncompleted (default), 1 = only completed, -1 = all",
          default: 0,
        },
        num: {
          type: "number",
          description: "Maximum number of tasks to return (default 20, max 1000)",
          default: 20,
        },
        fields: {
          type: "string",
          description:
            "Extra comma-separated fields: duedate,priority,note,folder,context,tag,status",
          default: "duedate,priority,note,folder,tag",
        },
      },
    },
  },
  {
    name: "get_task",
    description: "Retrieve complete details of a single task given its ID.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID task number" },
      },
      required: ["id"],
    },
  },
  {
    name: "add_task",
    description: "Add a new task to Toodledo.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Title of task (required)" },
        duedate: {
          type: "string",
          description: "Expiration date in format YYYY-MM-DD",
        },
        priority: {
          type: "number",
          description: "-1=Negative, 0=Low (default), 1=Medium, 2=High, 3=Top",
          default: 0,
        },
        note: { type: "string", description: "Additional notes" },
        tag: { type: "string", description: "Comma-separated tags" },
        folder: { type: "string", description: "Folder ID" },
      },
      required: ["title"],
    },
  },
  {
    name: "edit_task",
    description: "Edit one or more fields of an existing task.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Task ID to edit" },
        title: { type: "string", description: "New title" },
        duedate: { type: "string", description: "New expiration date YYYY-MM-DD" },
        priority: { type: "number", description: "-1/0/1/2/3" },
        note: { type: "string", description: "New notes" },
        tag: { type: "string", description: "New tag" },
        completed: {
          type: "number",
          description: "Timestamp Unix of completion, or 0 to reopen it",
        },
      },
      required: ["id"],
    },
  },
  {
    name: "complete_task",
    description: "Mark a task as complete.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID of the task to be completed" },
      },
      required: ["id"],
    },
  },
  {
    name: "delete_task",
    description: "Permanently delete a task.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "ID of the task to delete" },
      },
      required: ["id"],
    },
  },
  {
    name: "list_folders",
    description: "List all folders in your Toodledo account.",
    inputSchema: { type: "object", properties: {} },
  },
];

// ─── Tool handlers ─────────────────────────────────────────────────────────

async function handleTool(name, args) {
  switch (name) {
    case "list_tasks": {
      const params = {
        comp: args.comp ?? 0,
        num: args.num ?? 20,
        fields: args.fields ?? "duedate,priority,note,folder,tag",
      };
      const data = await apiGet("tasks/get.php", params);
      // Il primo elemento è il totale dei task
      const [meta, ...tasks] = Array.isArray(data) ? data : [null];
      return { total: meta?.total, tasks };
    }

    case "get_task": {
      const data = await apiGet("tasks/get.php", {
        id: args.id,
        fields: "duedate,priority,note,folder,context,tag,status,completed",
      });
      return data;
    }

    case "add_task": {
      const taskData = { title: args.title };
      if (args.duedate) taskData.duedate = args.duedate;
      if (args.priority !== undefined) taskData.priority = args.priority;
      if (args.note) taskData.note = args.note;
      if (args.tag) taskData.tag = args.tag;
      if (args.folder) taskData.folder = args.folder;

      const body = { tasks: JSON.stringify([taskData]) };
      const result = await apiPost("tasks/add.php", body);
      return result;
    }

    case "edit_task": {
      const taskData = { id: args.id };
      const fields = ["title", "duedate", "priority", "note", "tag", "completed"];
      for (const f of fields) {
        if (args[f] !== undefined) taskData[f] = args[f];
      }
      const body = { tasks: JSON.stringify([taskData]) };
      const result = await apiPost("tasks/edit.php", body);
      return result;
    }

    case "complete_task": {
      const completed = Math.floor(Date.now() / 1000);
      const body = { tasks: JSON.stringify([{ id: args.id, completed }]) };
      const result = await apiPost("tasks/edit.php", body);
      return result;
    }

    case "delete_task": {
      const body = { tasks: JSON.stringify([args.id]) };
      const result = await apiPost("tasks/delete.php", body);
      return result;
    }

    case "list_folders": {
      const data = await apiGet("folders/get.php");
      return data;
    }

    default:
      throw new Error(`Tool unknown: ${name}`);
  }
}

// ─── MCP Server ────────────────────────────────────────────────────────────

const server = new Server(
  { name: "toodledo-mcp", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  try {
    const result = await handleTool(name, args ?? {});
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  } catch (err) {
    return {
      content: [{ type: "text", text: `Errore: ${err.message}` }],
      isError: true,
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
