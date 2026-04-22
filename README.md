# Toodledo MCP Server

An MCP (Model Context Protocol) connector that lets Claude Desktop read and manage your tasks on [Toodledo](https://www.toodledo.com).

## Prerequisites

- Node.js 18+
- A Toodledo account
- Claude Desktop installed

## Setup in 4 steps

### 1. Install dependencies

```bash
cd toodledo-mcp
npm install
```

### 2. Register your app on Toodledo

1. Go to https://api.toodledo.com/3/index.php
2. Click **"Register your application"**
3. Set the **Redirect URI** to `http://localhost:3000/callback`
4. Copy your **Client ID** and **Client Secret**

### 3. Configure credentials

```bash
cp .env.example .env
# Open .env and fill in your Client ID and Client Secret
```

### 4. Authenticate (one time only)

```bash
npm run auth
```

Your browser will open automatically. Log into Toodledo, authorize the app, and you'll be redirected back.
Tokens are saved in `.tokens.json` and refreshed automatically.

---

## Claude Desktop Configuration

Open the Claude Desktop config file:

- **macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

Add the following entry (replace `/absolute/path/` with the actual path to this folder):

```json
{
  "mcpServers": {
    "toodledo": {
      "command": "node",
      "args": ["/absolute/path/toodledo-mcp/index.js"],
      "env": {
        "TOODLEDO_CLIENT_ID": "your_client_id",
        "TOODLEDO_CLIENT_SECRET": "your_client_secret"
      }
    }
  }
}
```

Restart Claude Desktop. You should see the 🔌 icon with the Toodledo tools available.

---

## Available Tools

| Tool | Description |
|------|-------------|
| `list_tasks` | List tasks, with optional filters for completed/incomplete |
| `get_task` | Get full details of a single task by ID |
| `add_task` | Create a new task |
| `edit_task` | Edit title, due date, priority, notes, or tags |
| `complete_task` | Mark a task as completed |
| `delete_task` | Permanently delete a task |
| `list_folders` | List all folders in the account |

## Example prompts with Claude

- *"Show me tasks due this week"*
- *"Add a task 'Buy groceries' with high priority for tomorrow"*
- *"Mark task ID 12345 as completed"*
- *"What tasks do I have in the Work folder?"*

## License

MIT