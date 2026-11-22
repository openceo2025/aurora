import { LookId, PersonalityId, VoiceId, type WorldView } from "@aurora/contracts";
import { useState } from "react";
import { z } from "zod";
import { createHttpTransport, prepareCommand } from "../../net/index.ts";
import { BottomSheet, Button, Notice } from "../../ui/index.ts";
import "./town.css";

export const HiringTerms = z.object({
  priceCoins: z.number().int().positive(),
  candidates: z.array(
    z.object({ lookId: LookId, name: z.string(), personality: PersonalityId, description: z.string() }),
  ),
});
type Terms = z.infer<typeof HiringTerms>;
type Candidate = Terms["candidates"][number];
const transport = createHttpTransport();

export function HireChoices({
  terms,
  employed,
  coins,
  onSelect,
}: {
  terms: Terms;
  employed: readonly string[];
  coins: number;
  onSelect: (candidate: Candidate) => void;
}) {
  return (
    <>
      <p>
        所持コイン {coins.toLocaleString("ja-JP")} · 雇用1人 {terms.priceCoins.toLocaleString("ja-JP")}コイン
      </p>
      <ul className="town-list">
        {terms.candidates.map((candidate) => (
          <li key={candidate.lookId}>
            <div>
              <h3>{candidate.name}</h3>
              <p>{candidate.description}</p>
            </div>
            {employed.includes(candidate.lookId) ? (
              <span>雇用済み</span>
            ) : (
              <Button aria-label={`${candidate.name}の雇用を確認`} onClick={() => onSelect(candidate)}>
                雇用を確認
              </Button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export function HiringDesk({ terms, world, refresh }: { terms: Terms; world: WorldView; refresh: () => void }) {
  const [target, setTarget] = useState<Candidate>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [hired, setHired] = useState("");
  const [prepared, setPrepared] = useState<ReturnType<typeof prepareCommand>>();
  const office = world.homes.find(({ id, front }) => id === world.activeHomeId && front === "ceo");
  if (!office) return <Notice>雇用するには事務所を開いてから来てください。</Notice>;
  const coins = world.wallet.coins;
  const enough = coins >= terms.priceCoins;

  async function hire(candidate: Candidate, homeId: NonNullable<typeof office>["id"]) {
    if (pending) return;
    setPending(true);
    setMessage("");
    const request =
      prepared ??
      prepareCommand(transport, {
        type: "shop.hire",
        homeId,
        build: {
          name: candidate.name,
          look: { kind: "catalogue", id: candidate.lookId },
          personality: { kind: "catalogue", id: candidate.personality },
          voiceId: VoiceId.parse("unrecorded"),
        },
      });
    try {
      const result = await request.send();
      setPrepared(undefined);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setHired(candidate.name);
      setTarget(undefined);
      refresh();
    } catch {
      setPrepared(request);
      setMessage("接続を確かめて、もう一度押してください。");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <h2>制作担当を雇う</h2>
      <p>標準のAIを使う候補です。事務所で作品の担当を任せられます。</p>
      {hired && <Notice>{hired}が事務所に加わりました。</Notice>}
      <HireChoices
        terms={terms}
        coins={coins}
        employed={office.agents.filter(({ role }) => role === "staff").map(({ look }) => look.id)}
        onSelect={(candidate) => {
          setTarget(candidate);
          setPrepared(undefined);
          setMessage("");
        }}
      />
      {target && (
        <BottomSheet
          open
          title={`${target.name}を雇う`}
          onClose={() => {
            if (!pending) setTarget(undefined);
          }}
        >
          <p>{target.description}</p>
          <p>
            費用 {terms.priceCoins}コイン。所持 {coins}コイン。
          </p>
          {enough ? (
            <p>雇用後は{coins - terms.priceCoins}コインになります。</p>
          ) : (
            <Notice>あと{terms.priceCoins - coins}コイン必要です。</Notice>
          )}
          {message && <Notice kind="warning">{message}</Notice>}
          <Button
            variant="primary"
            disabled={pending || (!enough && !prepared)}
            onClick={() => void hire(target, office.id)}
          >
            {pending ? "雇用手続き中…" : "雇う"}
          </Button>
        </BottomSheet>
      )}
    </>
  );
}
