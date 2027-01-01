export const BASE_URL = "http://127.0.0.1:8000/v1";

export type GatewayRequest = {
  id: string;
  time: string;
  client: string;
  method: "GET" | "POST";
  endpoint: string;
  model: string;
  status: number;
  ms: number;
};
