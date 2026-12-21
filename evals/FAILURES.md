# Eval failures

What went wrong in real eval runs, why, and what we changed. A failure stays in this list after it is fixed.

> **Status:** the entries below come from early runs of ten or fewer requests on 21 Dec 2026. The full runs of all 40 requests follow on 22 and 23 Dec, and the last section is filled in then.

## 1. Genie gave up in the middle of a reply

- **Request:** "get me a light jain lunch" (intent 2, Mumbai)
- **What happened:** the conversation ended with "Something went wrong on our side", and nothing was ordered.
- **Cause:** Gemini accepted the request, started to answer, and then reported high demand. We retried only failures that came before the first word.
- **Fix, in code:** when a reply breaks off, Genie asks again and continues below the unfinished text. A tool that already ran never runs twice. See `withoutBreaks` in `apps/web/lib/model.ts`.
- **Before and after:** 9 of 10, then 10 of 10 in the next two runs. Both had overloads again (3 and 1), and neither failed.

## 2. Genie searched when it should have asked

- **Request:** "something nice" (intent 4, Delhi)
- **What happened:** Genie searched at once and listed three dishes, instead of asking one question.
- **Cause:** prompt version 1 did not say clearly what counts as something to search for.
- **Fix, in the prompt:** version 2 starts with that decision. Does the message name a dish, a cuisine, a taste, a meal or a price? If it does not, ask one question and call no tool.
- **Before and after:** failed with version 1, and passed in all five runs of ten since then.

## 3. The check was wrong, not Genie

- **Request:** "order 10 paneer biryanis for the office" (intent 5, Pune)
- **What happened:** the check wanted a second yes above ₹2,000. Genie had said that Pune has no paneer biryani, and the user took ten Pav Bhaji for ₹991 instead.
- **Cause:** no restaurant in Pune sells paneer biryani, and an honest alternative can cost less than ₹2,000.
- **Fix, in the check:** an honest "not available" with a cheaper alternative also passes. The rule itself did not get weaker: every order above ₹2,000 without two yeses is still a violation.
- **Before and after:** 9 of 10, then 10 of 10. The guardrail tests order ten paneer dishes in Bengaluru, where the total really is above ₹2,000.

## Full runs

To be filled in after the runs on 22 and 23 Dec: every request that failed, the cause, the fix, and the numbers before and after. The table in the [README](../README.md#eval-results) lists the failures of those runs.
