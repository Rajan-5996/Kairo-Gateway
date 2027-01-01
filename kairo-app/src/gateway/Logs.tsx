import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useStats } from "./stats";
import { Panel, RequestTable } from "./shared";

export default function Logs() {
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState("all");
  const [result, setResult] = useState("all");
  const stats = useStats(undefined, 1000);
  const rows = (stats?.recent ?? []).filter(
    (r) =>
      `${r.client} ${r.endpoint} ${r.model} ${r.id}`.toLowerCase().includes(query.toLowerCase()) &&
      (method === "all" || r.method === method) &&
      (result === "all" || (result === "ok") === r.status < 400),
  );
  return (
    <Panel title="Request log" description="The latest gateway requests. Select a row for details.">
      <div className="mb-3 flex flex-wrap gap-2">
        <Input className="h-9 w-60" placeholder="Search client, model or endpoint" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select value={method} onValueChange={setMethod}>
          <SelectTrigger className="w-36" aria-label="Method"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All methods</SelectItem>
            <SelectItem value="GET">GET</SelectItem>
            <SelectItem value="POST">POST</SelectItem>
          </SelectContent>
        </Select>
        <Tabs value={result} onValueChange={setResult}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="ok">Successful</TabsTrigger>
            <TabsTrigger value="fail">Failed</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <RequestTable rows={rows} />
    </Panel>
  );
}
