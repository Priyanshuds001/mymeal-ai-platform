import { adminClient } from "@/lib/supabase/admin";
import { gatewayEnv, parsePaymentEvent, verifySignature } from "@/lib/billing/gateway";

/**
 * The payment partner's signed call (spec 010 AC-SUB-09, 10, 12). The raw body is checked against the gateway secret BEFORE anything is
 * read from it; an unsigned or wrongly signed call changes nothing. A verified event goes to `record_payment_event`, which processes each
 * gateway event id once, so the gateway's retries are safe. The server key is used only for that one function.
 *
 * Replies: 200 for anything handled or deliberately ignored (so the gateway stops retrying), 400 for a bad signature, 503 until the
 * gateway settings exist, 500 when the database call failed (so the gateway retries).
 */
export async function POST(request: Request) {
  const env = gatewayEnv();
  if (!env) return Response.json({ status: "payments_not_ready" }, { status: 503 });

  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-razorpay-signature"), env.webhookSecret)) {
    console.warn("billing webhook: bad signature");
    return Response.json({ status: "bad_signature" }, { status: 400 });
  }

  const eventId = request.headers.get("x-razorpay-event-id");
  const event = parsePaymentEvent(raw);
  if (!eventId || !event) return Response.json({ status: "ignored" }, { status: 200 });

  try {
    const { data, error } = await adminClient().rpc("record_payment_event", {
      p_event_id: eventId,
      p_subscription: event.subscriptionId,
      p_status: event.status,
      p_amount_paise: event.amountPaise,
      p_gateway_ref: event.gatewayRef,
      p_label: event.label,
    });
    if (error) {
      console.warn("billing webhook: database refused", error.code);
      return Response.json({ status: "retry" }, { status: 500 });
    }
    return Response.json({ status: data }, { status: 200 });
  } catch {
    return Response.json({ status: "retry" }, { status: 500 });
  }
}
