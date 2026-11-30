import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { searchSounds } from "./freesound/search.js";
import { downloadSound } from "./freesound/sounds.js";
import { VERSION } from "./version.js";

const SERVER_NAME = "freesound-mcp";
const SERVER_INSTRUCTIONS =
  "Search, inspect, and download Creative Commons sounds from Freesound. " +
  "Always report the license and author returned with each sound, and only " +
  "download audio when the user asked for it.";

function errorResult(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [{ type: "text", text: `Freesound MCP error: ${message}` }],
  };
}

function jsonResult(structuredContent: Record<string, unknown>): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(structuredContent, null, 2),
      },
    ],
    structuredContent,
  };
}

export function createServer(): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: VERSION },
    { instructions: SERVER_INSTRUCTIONS }
  );

  server.registerTool(
    "freesound_search",
    {
      title: "Freesound Search",
      description:
        "Search Freesound for Creative Commons sounds by keywords. Returns sound IDs, " +
        "names, durations, licenses, and preview URLs.",
      inputSchema: {
        query: z.string().describe("Search keywords"),
        maxDuration: z
          .number()
          .describe("Maximum duration of sounds in seconds")
          .optional(),
        license: z
          .string()
          .describe(
            "License name, for example 'Creative Commons 0', 'Attribution', or 'Attribution NonCommercial'"
          )
          .optional(),
      },
      outputSchema: {
        results: z.array(
          z.object({
            id: z.number().describe("Sound ID"),
            name: z.string().optional().describe("Sound name"),
            duration: z.number().optional().describe("Sound duration in seconds"),
            license: z.string().optional().describe("Sound license"),
            preview: z.string().optional().describe("Sound preview URL"),
          })
        ),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args): Promise<CallToolResult> => {
      try {
        const sounds = await searchSounds(args);
        return jsonResult({ results: sounds });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "freesound_download",
    {
      title: "Freesound Download",
      description:
        "Download a Freesound sound preview (MP3) to the local filesystem and return " +
        "the absolute file path.",
      inputSchema: {
        soundId: z.number().int().positive().describe("ID of the sound to download"),
        quality: z
          .enum(["hq", "lq"])
          .describe("Audio quality: 'hq' for high quality or 'lq' for low quality")
          .optional()
          .default("lq"),
        downloadDir: z
          .string()
          .describe("Custom download directory, defaults to ~/.freesound-mcp/downloads")
          .optional(),
      },
      outputSchema: {
        filePath: z.string().describe("Path where the file was downloaded"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args): Promise<CallToolResult> => {
      try {
        const filePath = await downloadSound({
          soundId: args.soundId,
          quality: args.quality,
          downloadDir: args.downloadDir,
        });
        return jsonResult({ filePath });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  return server;
}
