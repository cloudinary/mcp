/*
 * Error raised for an invalid tool selection.
 */

export type SelectionErrorCode =
  | "unknown_module"
  | "unknown_submodule"
  | "unknown_preset"
  | "unknown_tool"
  | "unknown_exclude"
  | "unknown_flag"
  | "unknown_parameter"
  | "invalid_component"
  | "invalid_value"
  | "multiple_actions"
  | "conflicting_modes"
  | "mode_not_available";

export class SelectionError extends Error {
  readonly code: SelectionErrorCode;
  readonly valid: string[];

  constructor(code: SelectionErrorCode, message: string, valid: string[] = []) {
    super(message);
    this.name = "SelectionError";
    this.code = code;
    this.valid = valid;
  }

  // Body returned to the client.
  toJSON() {
    return {
      error: { code: this.code, message: this.message, valid: this.valid },
    };
  }
}
