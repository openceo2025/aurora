import type { AgentView, ProjectView, WorkId, WorkView } from "@aurora/contracts";
import { Button, Notice } from "../../ui/index.ts";

export function OfficeQueue({
  projects,
  agents,
  works,
  onOpen,
}: {
  projects: readonly ProjectView[];
  agents: readonly Pick<AgentView, "id" | "name">[];
  works: readonly WorkView[];
  onOpen: (id: WorkId) => void;
}) {
  return (
    <div className="office-home-brief">
      <h3>進行中</h3>
      {projects.length === 0 ? (
        <p>いま進めている仕事はありません。</p>
      ) : (
        <ul className="office-queue-list">
          {projects.map((project) => (
            <li key={project.id}>
              <strong>{project.title ?? "制作中の作品"}</strong>
              <p>
                担当{" "}
                {project.agentIds.map((id) => agents.find((agent) => agent.id === id)?.name ?? "つくり手").join("・")}
              </p>
              <p>{project.steps.findLast(({ state }) => state === "running")?.label ?? "制作の順番を待っています。"}</p>
            </li>
          ))}
        </ul>
      )}
      <h3>完成・発表した作品</h3>
      {works.length === 0 ? (
        <Notice>まだ完成した作品はありません。</Notice>
      ) : (
        <ul className="office-queue-list">
          {works.map((work) => (
            <li key={work.id}>
              <strong>{work.title}</strong>
              {work.state === "blocked" ? (
                <p>確認を通らなかった作品</p>
              ) : (
                <>
                  <p>{work.state === "released" ? "発表済み" : "事務所に保管中"}</p>
                  <Button aria-label={`${work.title}を開く`} onClick={() => onOpen(work.id)}>
                    作品を開く
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
