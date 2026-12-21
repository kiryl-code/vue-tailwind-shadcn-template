export class ApiError extends Error {
    public readonly status: number;
    public readonly name: string;
    public readonly message: string;

    constructor(status: number, name: string, message: string) {
        super(name);

        this.status = status;
        this.name = name;
        this.message = message;
    }
}