import { Button } from "../../ui/index.ts";

export function ApplauseButton({ sent, sending, onSend }: { sent: boolean; sending?: boolean; onSend: () => void }) {
  return sent ? (
    <p role="status">拍手を送りました</p>
  ) : (
    <Button variant="primary" disabled={sending} onClick={onSend}>
      {sending ? "拍手を送っています" : "拍手を送る"}
    </Button>
  );
}
