/** A request the clinic says no to: the status and the type of the error the backend would give. */
export class Refusal extends Error {
  readonly status: number;
  readonly type: string;

  constructor(status: number, type: string) {
    super(type);
    this.name = 'Refusal';
    this.status = status;
    this.type = type;
  }
}
