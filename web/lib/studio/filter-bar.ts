export type FilterOperator =
  | "contains"
  | "does_not_contain"
  | "is"
  | "is_not"
  | "in_last"
  | "before"
  | "after"
  | "between";

export type FilterColumn =
  | "name"
  | "description"
  | "created_at"
  | "updated_at"
  | "created_by"
  | "updated_by";

export interface Filter {
  id: string;
  column: FilterColumn;
  operator: FilterOperator;
  value: string;
}

export interface FilterBarUser {
  id: string;
  name?: string;
}

export const COLUMN_LABELS: Record<FilterColumn, string> = {
  name: "Name",
  description: "Description",
  created_at: "Date created",
  updated_at: "Date updated",
  created_by: "Created by",
  updated_by: "Updated by",
};

export const COLUMNS = Object.entries(COLUMN_LABELS) as [
  FilterColumn,
  string,
][];

const TEXT_OPERATORS = {
  contains: "contains",
  does_not_contain: "does not contain",
  is: "is",
  is_not: "is not",
} as const;

export const TEXT_OPERATOR_ENTRIES = Object.entries(TEXT_OPERATORS) as [
  keyof typeof TEXT_OPERATORS,
  string,
][];

export const DATE_PRESETS = [
  { label: "Last 7 days", value: "7d" },
  { label: "Last 30 days", value: "30d" },
  { label: "Last 3 months", value: "3m" },
  { label: "All time", value: "all" },
];

export const isTextColumn = (column: FilterColumn) =>
  column === "name" || column === "description";

export const isUserColumn = (column: FilterColumn) =>
  column === "created_by" || column === "updated_by";

/** The operator of a column that has only one; a text column asks for it. */
export function onlyOperator(column: FilterColumn): FilterOperator | null {
  if (isUserColumn(column)) return "is";
  return isTextColumn(column) ? null : "in_last";
}

export const firstValue = (column: FilterColumn) =>
  isTextColumn(column) || isUserColumn(column) ? "" : "7d";

const operatorLabel = (operator: FilterOperator): string | undefined =>
  (TEXT_OPERATORS as Partial<Record<FilterOperator, string>>)[operator];

/** The title of a step: the column, and the operator of a text column once it is chosen. */
export const stepTitle = (
  column: FilterColumn,
  operator: FilterOperator | null,
) =>
  operator && isTextColumn(column)
    ? `${COLUMN_LABELS[column]} ${operatorLabel(operator)}`
    : COLUMN_LABELS[column];

export function filterLabel({ column, operator, value }: Filter): string {
  const label = COLUMN_LABELS[column];
  if (isTextColumn(column))
    return `${label} ${operatorLabel(operator) || operator} "${value}"`;
  if (isUserColumn(column)) return label;
  const preset = DATE_PRESETS.find((p) => p.value === value);
  return `${label}: ${preset ? preset.label : value}`;
}

export const usersById = (users: FilterBarUser[]) =>
  new Map(users.map((user) => [user.id, user]));

/** The person that a filter names, by id alone when they are not in the list. */
export const filterUser = (
  { column, value }: Filter,
  users: Map<string, FilterBarUser>,
): FilterBarUser | undefined =>
  isUserColumn(column) && value
    ? (users.get(value) ?? { id: value })
    : undefined;
