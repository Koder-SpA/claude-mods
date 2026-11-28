# Agente de cliente

Walks through setting up the AI customer-service agent for a new client business
in Lazzo, using the 4D method (Delegation, Description, Discernment, Diligence)
from Anthropic's "AI Fluency for Small Businesses" course.

- Skill: `agente-cliente` (triggers on "configurar agente para un cliente",
  "onboarding de cliente en Lazzo", "prompt del agente de un negocio").
- Output: a client spec (`template.md` is the fill-in form) and the agent's
  configuration loaded where the product stores it.
- Never invents prices or hours: it leaves placeholders and lists what is missing.

```
/plugin install agente-cliente@koderspa
```

MIT. No telemetry.
