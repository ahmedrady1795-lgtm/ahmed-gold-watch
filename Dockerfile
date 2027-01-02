FROM public.ecr.aws/docker/library/node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN node tests/chart-explorer.cjs && node tests/market-instruments.cjs && node tests/early-scout.cjs && node tests/sniper-early-upgrade.cjs && node tests/sniper-market-context.cjs
RUN node tests/news-event-review.cjs && node tests/news-forecast-sources.cjs
RUN node tests/news-verified-bls.cjs && node tests/pre-news-gold-lean.cjs && node tests/news-calendar-coherence.cjs && node tests/news-official-2027.cjs
RUN node tests/scalp-research-archive.mjs
RUN node tests/scalp-early-execution.cjs
RUN node tests/btc-quote-coherence.cjs
RUN node --experimental-strip-types tests/reference-price.mjs
RUN node tests/gold-early-execution.cjs
RUN node tests/btc-opening-memory.mjs && node tests/gold-market-memory.mjs && node tests/gold-stream-m1.mjs && node tests/paxg-flow.cjs && node tests/gold-liquidity-continuity.cjs && node tests/local-candle-ml.cjs
RUN node tests/sniper-chart-command.cjs && node tests/sniper-gold-local-watch.cjs && node tests/qannas-market-quality.cjs && node tests/qannas-research-navigation.cjs
RUN node tests/market-lead-ai.cjs && node tests/sniper-m5-visible-prebreak.cjs
RUN node tests/sniper-m1-reclaim-watch.cjs
RUN node tests/ai-health-recovery.cjs
RUN node tests/flow-profile-decision.cjs && node tests/sniper-order-flow-observation.cjs
RUN node tests/btc-kraken-taker-flow.cjs
RUN node tests/gold-opening-call.mjs && node tests/gold-preparation-lead.mjs && node --experimental-strip-types tests/gold-spot-fallback.mjs && node tests/chart-feed-isolation.cjs
RUN node tests/chart-last-good.cjs && node tests/gold-chart-frames.cjs
RUN node tests/sniper-risk-plan.cjs && node tests/next-move-cooldown.cjs && node tests/btc-provider-continuity.cjs && node tests/ai-service-warmup.cjs
RUN node tests/web-source-resilience.cjs && node tests/scalp-learning.cjs && node tests/scalp.cjs && node tests/m1-adaptive-causal.cjs && node tests/m1-relative-edge.cjs && node tests/m1-regime-expert.cjs && node tests/m1-conflict-arbiter.cjs && node tests/m1-regime-recovery.cjs && node tests/m1-forward-online-learning.cjs && node tests/scalp-m1-tick-evidence.cjs && node tests/scalp-every-m1.cjs && node tests/scalp-btc-every-m1.cjs && node tests/scalp-m1-paired-proof.cjs && node tests/scalp-m1-forward-quality.cjs
# Hard-block production deployment on a regression in the target scorecard.
# This tests the scorer's stated expiry time and rejects ambiguous OHLC fills.
RUN node tests/direction.cjs && node tests/sniper-decision-engine.cjs && node tests/institutional-price-action.cjs && node tests/liquidity-sweep-confirmation.cjs && node tests/sniper-ui-dedup.cjs && node tests/sniper-command-layout.cjs && node tests/scalp-forward-reach.cjs && node tests/scalp-nearest-target.cjs && node tests/scalp-cost-context.cjs && node tests/chart-first-news-ticker.cjs && node tests/predator-fusion-causal.cjs && node tests/ml-data-quality.cjs && node tests/market-tool-quality.cjs && node tests/news-alert-window.cjs && node tests/news-intelligence.cjs && node tests/indicators.cjs && node tests/home-news-singleton.cjs && node tests/professional-move.cjs && node tests/ai-model-certification.cjs && node tests/execution-readiness.cjs && node tests/mt5-bridge-safety.cjs && node tests/optional-market-evidence.cjs && node tests/gold-feed-order.cjs && node tests/btc-history-nonblocking.cjs && node tests/ai-stall-recovery.cjs && node tests/pre-move-pressure.cjs && node tests/forecast-evidence-gate.cjs && node tests/trend-confirmation.cjs && node tests/four-hour-structure.cjs && node tests/continuous-direction.cjs && node tests/sniper-stability.cjs && node tests/long-range-targets.cjs && node tests/sniper-entry-candle.cjs && node tests/sniper-outlook.cjs && node tests/forecast-illustration.cjs && node tests/forecast-journal.cjs
RUN node tests/sniper-m1-live-proof-ui.cjs && node tests/sniper-m15-snapshot.cjs && node tests/sniper-m15-hunt-proof.cjs && node tests/sniper-m15-early-flow.cjs && node tests/sniper-2026-intelligence.cjs && node tests/sniper-scenario-director-2026.cjs && node tests/sniper-m15-forward-proof.cjs && node tests/sniper-archive.mjs && node tests/sniper-m15-scenario.cjs && node tests/sniper-m15-analogue-obstacle.cjs && node tests/sniper-m15-stability.cjs && node tests/sniper-m15-visual-alignment.cjs && node tests/sniper-m15-archive.cjs && node tests/sniper-m15-liquidity.cjs && node tests/sniper-m15-reactions.cjs && node tests/sniper-m15-future-zones.cjs && node tests/sniper-movement-outlook.cjs && node tests/sniper-scorecard.cjs && node tests/ghost-forecast.cjs && node tests/visual-forecast-candles.cjs && node tests/first-candle-audit.cjs && node tests/live-next-strategies.cjs && node tests/sniper-chart-direction-clean.cjs && node tests/sniper-chart-precision.cjs && node tests/conditional-target-candles.cjs && node tests/btc-chart-source-guard.cjs && node tests/gold-market-session.cjs && node tests/gold-trained-shadow.cjs && node tests/forecast-motion.cjs && node tests/forecast-motion-causal.cjs && node tests/sniper-watch.cjs && node tests/liquidity-foundation.cjs && node tests/sniper-decision-guide.cjs && node tests/move-reach-confidence.cjs && node tests/chart-professional-cockpit.cjs && node tests/chart-premium-layout.cjs && node tests/chart-zone-merge.cjs && node tests/chart-observation-radar.cjs && node tests/btc-orderflow.cjs && node tests/chart-live-breakout-display.cjs && node tests/btc-structural-scenario.cjs && node tests/btc-feed-time-integrity.cjs && node tests/btc-forward-observation.cjs && node tests/sniper-chart-playbook.cjs && node tests/sniper-strategies.cjs && node tests/gold-tick-quality.cjs && node tests/client-market-freshness.cjs && node tests/background-ai-cycle.cjs && node tests/chart-visibility.cjs && node tests/chart-history.cjs && node tests/ai-readiness.cjs
RUN node tests/gc-futures-feed.cjs && node tests/institutional-preparation-radar.cjs && node tests/gold-mt5-dom.cjs && node tests/gold-liquidity-radar.mjs && node tests/sniper-m15-walkforward.cjs && node tests/order-flow-microstructure.cjs && node tests/radar-shadow-score.cjs && node tests/order-flow-radar.mjs && node tests/sniper-radar-next-candle.cjs
# Spot liquidity and absorption checks are mandatory before publishing the dashboard.
RUN node tests/sniper-m15-focus-watch.cjs && node tests/sniper-market-structure.cjs && node tests/sniper-hunter-layout.cjs && node tests/sniper-smart-money-hunter.cjs && node tests/sniper-m15-observer.cjs && node tests/sniper-no-future-candles.cjs && node tests/sniper-m15-chart-clean.cjs && node tests/sniper-m15-watch-guide.cjs && node tests/sniper-m1-candle-hunter.cjs && node tests/sniper-m1-priority.cjs
RUN node tests/sniper-live-opportunity.cjs && node tests/sniper-movement-proof.cjs && node tests/sniper-m5-candle-lean.cjs && node tests/sniper-early-setup.cjs
RUN node tests/spot-radar.cjs && node tests/spot-accumulation.cjs && node tests/binance-cooldown.cjs
RUN node --experimental-strip-types tests/brain-stability.mjs
RUN node tests/ai-transport-regression.cjs && node tests/neural-request-budget.cjs && node tests/sniper-health.cjs && node tests/health-view.cjs && node tests/brain-evidence-page.cjs && node tests/mt5-public-view.cjs
# Source outages, malformed AI flags and stale free-tier readiness are release regressions.
RUN node tests/gold-extra-venues.cjs && node --experimental-strip-types tests/gold-extra-venue-recovery.mjs && node --experimental-strip-types tests/ai-certification-strict.mjs && node --experimental-strip-types tests/sniper-health-config.mjs
RUN node --experimental-strip-types tests/cross-asset-lag-research.mjs && node --experimental-strip-types tests/cross-asset-tick-shadow.mjs && node tests/server-tick-integrity.cjs && node --experimental-strip-types tests/preparation-release-delta.mjs
RUN node --experimental-strip-types tests/mt5-btc-demo-plan.mjs
RUN node --experimental-strip-types tests/spot-forward-audit.mjs
# Nonblocking upstream probes distinguish API outages from algorithm bugs.
RUN node scripts/spot-market-probe.mjs
RUN npm run build

FROM public.ecr.aws/docker/library/node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=builder /app /app
EXPOSE 3000
CMD ["node","scripts/start-with-audit-archive.mjs"]
