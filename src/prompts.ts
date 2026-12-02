import { completable, type McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

export const FREESOUND_LICENSE_COMPLETIONS = [
  "Creative Commons 0",
  "Attribution",
  "Attribution NonCommercial",
] as const;

function completeLicense(value: string): string[] {
  const query = value.trim().toLowerCase();
  if (!query) {
    return [...FREESOUND_LICENSE_COMPLETIONS];
  }
  return FREESOUND_LICENSE_COMPLETIONS.filter((license) =>
    license.toLowerCase().includes(query)
  );
}

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "freesound_search_plan",
    {
      title: "Plan a Freesound Search",
      description:
        "Create and execute a Freesound search plan for a sound-design or media brief.",
      argsSchema: z.object({
        brief: z
          .string()
          .describe("What kind of sound you need and where it will be used"),
        maxDuration: z
          .string()
          .optional()
          .describe("Maximum duration in seconds"),
        license: completable(
          z.string().describe("Required license, e.g. 'Creative Commons 0'"),
          completeLicense
        ).optional(),
      }),
    },
    (args) => {
      const maxDuration = args.maxDuration?.trim() || "no limit";
      const license = args.license?.trim() || "any license";
      return {
        description: "Freesound search plan",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                `Plan and run a Freesound search for: "${args.brief}".`,
                `Constraints: maximum duration ${maxDuration} seconds; license ${license}.`,
                "",
                "1. Propose 3-6 keyword variants, including useful negative terms.",
                "2. Call freesound_search with the best variant and the constraints.",
                "3. Review id, name, duration, author, license, and preview for each result.",
                "4. Shortlist the best matches and explain the trade-offs.",
                "5. Do not download audio unless the user explicitly asks.",
              ].join("\n"),
            },
          },
        ],
      };
    }
  );

  server.registerPrompt(
    "freesound_license_attribution",
    {
      title: "Generate Freesound Attribution",
      description:
        "Produce a one-line credit, a credits block, and license obligations for a Freesound sound.",
      argsSchema: z.object({
        soundName: z.string().describe("Name of the sound"),
        author: z.string().describe("Uploader username"),
        license: completable(
          z.string().describe("License name, e.g. 'Attribution'"),
          completeLicense
        ),
        sourceUrl: z
          .string()
          .optional()
          .describe("Freesound page URL for the sound"),
      }),
    },
    (args) => {
      const sourceUrl = args.sourceUrl?.trim() || "https://freesound.org";
      return {
        description: "Freesound attribution package",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                "Generate an attribution package for this Freesound sound:",
                `- Sound: ${args.soundName}`,
                `- Author: ${args.author}`,
                `- License: ${args.license}`,
                `- Source: ${sourceUrl}`,
                "",
                "Provide:",
                "1. A one-line attribution using the form: \"<sound name>\" by <author>, licensed under <license>, via Freesound (<url>).",
                "2. A short credits block suitable for a video description or game credits.",
                "3. License-specific obligations, including whether commercial use is allowed and whether attribution is required.",
              ].join("\n"),
            },
          },
        ],
      };
    }
  );

  server.registerPrompt(
    "freesound_sound_design_palette",
    {
      title: "Build a Freesound Sound Palette",
      description:
        "Build a layered sound palette (ambience, foley, accents) from Freesound search and similar sounds.",
      argsSchema: z.object({
        scene: z.string().describe("Scene, setting, or interaction to sonify"),
        mood: z.string().optional().describe("Desired mood or energy"),
        maxDuration: z
          .string()
          .optional()
          .describe("Maximum duration per sound in seconds"),
      }),
    },
    (args) => {
      const mood = args.mood?.trim() || "neutral";
      const maxDuration = args.maxDuration?.trim() || "no limit";
      return {
        description: "Freesound sound-design palette",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                `Design a layered sound palette for: "${args.scene}".`,
                `Mood: ${mood}. Maximum duration per sound: ${maxDuration} seconds.`,
                "",
                "1. Search for ambience, foley, and accent layers with freesound_search.",
                "2. Use freesound_similar to find variations of the strongest candidates.",
                "3. Group the results into ambience, movement/foley, and accents.",
                "4. For every sound, report id, name, duration, author, license, and preview URL.",
                "5. Recommend download quality and flag any Attribution NonCommercial licenses.",
              ].join("\n"),
            },
          },
        ],
      };
    }
  );
}
