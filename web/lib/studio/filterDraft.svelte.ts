import {
  firstValue,
  onlyOperator,
  type Filter,
  type FilterColumn,
  type FilterOperator,
} from "./filter-bar";

/** The filter being made or changed in a FilterBar, step by step: column, operator, value. */
export class FilterDraft {
  /** Its menu is open. */
  open = $state(false);
  column = $state<FilterColumn | null>(null);
  operator = $state<FilterOperator | null>(null);
  value = $state("");
  /** The filter being changed; none for a new one. */
  private editing = $state<string | null>(null);

  /** The menu of this filter is open; null asks for the menu of a new one. */
  at(id: string | null) {
    return this.open && this.editing === id;
  }
  edit(filter: Filter) {
    this.editing = filter.id;
    this.column = filter.column;
    this.operator = onlyOperator(filter.column) ?? filter.operator;
    this.value = filter.value;
    this.open = true;
  }
  /** The menu of this filter closed. Another filter's draft stays. */
  leave(id: string) {
    if (this.editing === id) this.reset();
  }
  reset() {
    this.open = false;
    this.column = null;
    this.operator = null;
    this.value = "";
    this.editing = null;
  }
  pickColumn(column: FilterColumn) {
    this.column = column;
    this.operator = onlyOperator(column);
    this.value = firstValue(column);
  }
  pickOperator(operator: FilterOperator) {
    this.operator = operator;
  }
  /** One step back: from the value of a text column to its operators, else to the columns. */
  back() {
    if (!this.column || onlyOperator(this.column) || !this.operator)
      this.column = null;
    this.operator = null;
  }
  /** The filters with this one in the place of the one being changed, or at the end. */
  put(filters: Filter[], value: string): Filter[] {
    const { column, operator, editing } = this;
    if (!column || !operator) return filters;
    const made = { column, operator, value };
    return editing
      ? filters.map((f) => (f.id === editing ? { id: f.id, ...made } : f))
      : [...filters, { id: crypto.randomUUID(), ...made }];
  }
}
