import { isIdentifierColumn, isTimeColumn, profileColumns, recommendedMeasuresFromProfiles } from "./kpi";
import type { AiMode, DataRow } from "./types";

export function buildTryAskingPrompts(rows: DataRow[], mode: AiMode, hasDashboard = false): string[] {
  const profiles = profileColumns(rows);
  const measures = recommendedMeasuresFromProfiles(profiles, rows.length);
  const dimensions = profiles.filter((column) => column.type !== "number" && !isIdentifierColumn(column.name) && column.unique >= 2);
  const timeDimensions = dimensions.filter((column) => column.type === "date" || isTimeColumn(column.name));
  const categoryDimensions = dimensions.filter((column) => !timeDimensions.includes(column) && column.unique <= 40);
  const metric = measures[0];
  const secondMetric = measures[1];
  const category = categoryDimensions[0]?.name;
  const time = timeDimensions[0]?.name;
  const prompts: string[] = [];
  const add = (prompt: string) => { if (!prompts.includes(prompt)) prompts.push(prompt); };

  if (mode === "charts") {
    if (metric && category) add(`Which charts best show ${metric} by ${category}?`);
    if (metric && time) add(`Show me the ${metric} trend over ${time}.`);
    if (metric && secondMetric) add(`Which KPIs should I track for ${metric} and ${secondMetric}?`);
    if (category) add(`Which chart helps compare ${metric ?? "record count"} across ${category}?`);
    add("Help me outline a dashboard for this dataset.");
    add("Which chart types fit this dataset?");
    add("Which columns should I chart together?");
  } else {
    if (metric && time) add(`Why did ${metric} change over ${time}?`);
    if (metric && category) add(`What drives ${metric} across ${category}?`);
    if (metric && category) add(`Which ${category} groups have the lowest ${metric}?`);
    if (secondMetric) add(`What actions can improve ${secondMetric}?`);
    if (metric) add(`Where is ${metric} strongest and weakest?`);
    if (hasDashboard) add("Summarize my dashboard and suggest next steps.");
    add("What are the biggest risks in this data?");
    add("Where are the gaps in this data?");
  }

  return prompts.slice(0, 4);
}
