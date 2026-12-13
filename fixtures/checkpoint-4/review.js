window.ksReview = {
  "version": "checkpoint-4@1",
  "studies": [
    {
      "domain": "ai-engineer",
      "pin": {
        "version": "0.12.0",
        "head": "20261120120000",
        "fingerprint": "sha256:de0b4820cecdeddbd47ba0b505e320596d6eaef1d3a056fdb1e8fadfac25687c",
        "historySubjects": [
          "orbital-standard"
        ],
        "historyType": "model_offering",
        "stream": "offering_limit",
        "unit": "rpm",
        "queries": [
          "entity.resolve",
          "entity.at",
          "facts.history_for_stream",
          "facts.locators"
        ]
      },
      "jobs": [
        {
          "chat": "sha256:a4c493599a42614eb2d0654e2938e0d7ade95bae4d63c9fe17d5ff7bb192a994",
          "stage": "sha256:a4c493599a42614eb2d0654e2938e0d7ade95bae4d63c9fe17d5ff7bb192a994",
          "settings": {
            "role": "ingestion",
            "domain": "ai-engineer",
            "standing": "Keep source IDs exact and explain disagreements.",
            "skill": "knowledge-ingest@1.3.0",
            "tools": [
              {
                "operation": "schema.search",
                "tool": "knowledge_inspect",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "query"
                ]
              },
              {
                "operation": "schema.get",
                "tool": "knowledge_inspect",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "id"
                ]
              },
              {
                "operation": "ingest.plan",
                "tool": "knowledge_ingest",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "intent"
                ]
              },
              {
                "operation": "retrieve.evidence_units",
                "tool": "knowledge_retrieve",
                "action": "knowledge.read",
                "requires": null,
                "required": []
              }
            ],
            "deny": [
              "self-approval",
              "apply",
              "publication"
            ],
            "outputs": [
              "candidate",
              "placement plan",
              "expected questions",
              "proposed change",
              "preview digest"
            ],
            "route": "ingestion/dated-fact",
            "active": [
              "knowledge-ingest@1.3.0",
              "20261120120000"
            ],
            "excluded": {
              "ingest.apply": "Proposal scope only",
              "approval": "John or an authorized person must decide",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only"
            },
            "method": "## The proposal rule (overrides every shortcut)\n\n1. **Cite or stage.** Every fact/relationship/event proposal cites ≥ 1 `{ runId, claimId }` from a sealed run.\n   Anything you cannot cite becomes `candidate.stage` with a `reason`, or is left out.\n2. **Declare time twice.** Every fact has a `worldInterval` (`from` required) and a `temporalBasis`\n   (`explicit` with an `extent` quoting the date; `observation_bounded` when the source only proves \"true when captured\").\n   Knowledge time is handled by the executor.",
            "methodDigest": "sha256:8411497e7071509fc379a78b8ce98a50b3f5e04b0e439bc2054a06e4a0dcf095",
            "harness": {
              "tools": true,
              "skills": true,
              "network": false,
              "sandbox": "read-only",
              "location": "in-process"
            },
            "registry": "sha256:406e9fb2e322403496f369df8267f7cc10b1008afe22fb4eb0e3b04d5fc5ef76",
            "domainPin": "sha256:2fad1391b39ddc524ce4ca80dbf72feb28ba3310f2c13574da0f30d0f1d8af11",
            "profileRefs": [
              "instruction_part:source-evidence@1",
              "agent_profile:release-research@1",
              "harness_profile:release-worker@1",
              "workflow_profile:release-workflow@1",
              "transfer_profile:release-transfer@1"
            ],
            "status": "preview",
            "initialTokens": 200,
            "digest": "sha256:a4c493599a42614eb2d0654e2938e0d7ade95bae4d63c9fe17d5ff7bb192a994"
          },
          "costs": [
            {
              "step": 1,
              "lookup": "method",
              "tokens": 130
            },
            {
              "step": 2,
              "lookup": "route card",
              "tokens": 112
            },
            {
              "step": 3,
              "lookup": "authorized slice",
              "tokens": 1411
            },
            {
              "step": 4,
              "lookup": "optional example",
              "tokens": 32
            }
          ],
          "removed": {
            "status": "refused",
            "reason": "MISSING_TOOL",
            "active": [],
            "tools": [],
            "missing": [
              "schema.search",
              "schema.get",
              "ingest.plan"
            ],
            "excluded": {
              "ingest.apply": "Proposal scope only",
              "approval": "John or an authorized person must decide",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only",
              "schema.search": "Harness cannot call tools",
              "schema.get": "Harness cannot call tools",
              "ingest.plan": "Harness cannot call tools",
              "retrieve.evidence_units": "Harness cannot call tools"
            }
          },
          "retired": {
            "status": "refused",
            "reason": "STALE_GUIDANCE",
            "active": [],
            "tools": [],
            "missing": [],
            "excluded": {
              "ingest.apply": "Proposal scope only",
              "approval": "John or an authorized person must decide",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only"
            }
          }
        },
        {
          "chat": "sha256:c5464a37cdae6f1bd5072eac8d7885436b7d53597899567a12a9b26ef0c4872d",
          "stage": "sha256:c5464a37cdae6f1bd5072eac8d7885436b7d53597899567a12a9b26ef0c4872d",
          "settings": {
            "role": "retrieval",
            "domain": "ai-engineer",
            "standing": "Keep source IDs exact and explain disagreements.",
            "skill": "knowledge-retrieval-and-evidence@1.3.0",
            "tools": [
              {
                "operation": "retrieve.query",
                "tool": "knowledge_retrieve",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "intent"
                ]
              },
              {
                "operation": "retrieve.evidence_units",
                "tool": "knowledge_retrieve",
                "action": "knowledge.read",
                "requires": null,
                "required": []
              },
              {
                "operation": "inspect.read",
                "tool": "knowledge_inspect",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "captureId"
                ]
              }
            ],
            "deny": [
              "producer transcript",
              "answer key",
              "content changes",
              "publication"
            ],
            "outputs": [
              "frozen packet",
              "ranked references",
              "exact passage",
              "gaps and reasons"
            ],
            "route": "Scoped history → ranked passages → original bytes → abstain on gaps",
            "active": [
              "knowledge-retrieval-and-evidence@1.3.0",
              "20261120120000"
            ],
            "excluded": {
              "retrieve.replay": "No installed citation custody",
              "retrieve.run": "No configured gateway. Ranking runs in a local double.",
              "ingest.plan": "Fresh reader has no producer access",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only"
            },
            "method": "- Use `retrieve.query` for an authorized named query. Inspect `ks describe operation:retrieve.query` on the executor connection or use `knowledge_describe` if connected through the gateway. Supply the named intent and typed filters. A named history query can answer what was known on a date without an embedding.",
            "methodDigest": "sha256:97b8ef77ada1b9c69e43aa538221839358e1955976576e88eedeb8a900fa09b3",
            "harness": {
              "tools": true,
              "skills": true,
              "network": false,
              "sandbox": "read-only",
              "location": "in-process"
            },
            "registry": "sha256:406e9fb2e322403496f369df8267f7cc10b1008afe22fb4eb0e3b04d5fc5ef76",
            "domainPin": "sha256:2fad1391b39ddc524ce4ca80dbf72feb28ba3310f2c13574da0f30d0f1d8af11",
            "profileRefs": [
              "instruction_part:source-evidence@1",
              "agent_profile:release-research@1",
              "harness_profile:release-worker@1",
              "workflow_profile:release-workflow@1",
              "transfer_profile:release-transfer@1"
            ],
            "status": "preview",
            "initialTokens": 195,
            "digest": "sha256:c5464a37cdae6f1bd5072eac8d7885436b7d53597899567a12a9b26ef0c4872d"
          },
          "costs": [
            {
              "step": 1,
              "lookup": "method",
              "tokens": 78
            },
            {
              "step": 2,
              "lookup": "scoped question",
              "tokens": 58
            },
            {
              "step": 3,
              "lookup": "ranked packet",
              "tokens": 184
            },
            {
              "step": 4,
              "lookup": "exact passage",
              "tokens": 123
            },
            {
              "step": 5,
              "lookup": "gap search",
              "tokens": 99
            }
          ],
          "removed": {
            "status": "refused",
            "reason": "MISSING_TOOL",
            "active": [],
            "tools": [],
            "missing": [
              "retrieve.query",
              "retrieve.evidence_units"
            ],
            "excluded": {
              "retrieve.replay": "No installed citation custody",
              "retrieve.run": "No configured gateway. Ranking runs in a local double.",
              "ingest.plan": "Fresh reader has no producer access",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only",
              "retrieve.query": "Harness cannot call tools",
              "retrieve.evidence_units": "Harness cannot call tools",
              "inspect.read": "Harness cannot call tools"
            }
          },
          "retired": {
            "status": "refused",
            "reason": "STALE_GUIDANCE",
            "active": [],
            "tools": [],
            "missing": [],
            "excluded": {
              "retrieve.replay": "No installed citation custody",
              "retrieve.run": "No configured gateway. Ranking runs in a local double.",
              "ingest.plan": "Fresh reader has no producer access",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only"
            }
          }
        },
        {
          "chat": "sha256:fb6ac3ba7c76fc27b93a177629ec8a70473ea461bd4445adc39904d8557fd2dd",
          "stage": "sha256:fb6ac3ba7c76fc27b93a177629ec8a70473ea461bd4445adc39904d8557fd2dd",
          "settings": {
            "role": "review",
            "domain": "ai-engineer",
            "standing": "Keep source IDs exact and explain disagreements.",
            "skill": "knowledge-verification@1.5.0",
            "tools": [
              {
                "operation": "inspect.read",
                "tool": "knowledge_inspect",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "captureId"
                ]
              },
              {
                "operation": "retrieve.evidence_units",
                "tool": "knowledge_retrieve",
                "action": "knowledge.read",
                "requires": null,
                "required": []
              },
              {
                "operation": "retrieve.explain",
                "tool": "knowledge_retrieve",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "runId"
                ]
              }
            ],
            "deny": [
              "producer privileges",
              "approval",
              "admission",
              "publication"
            ],
            "outputs": [
              "assessment by dimension",
              "uncovered claims",
              "review recommendation"
            ],
            "route": "Check each use, contrary passage and uncovered finding. Hold for a person.",
            "active": [
              "knowledge-verification@1.5.0",
              "20261120120000"
            ],
            "excluded": {
              "ingest.plan": "Separate producer",
              "admission": "KS decision outside this rehearsal",
              "approval": "Person only",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only"
            },
            "method": "## Non-negotiable rules\n\n- Never treat display excerpts as selectors.\n- Never retry with the producer deployment.\n- Never call provider SDKs directly for admitted verification.\n- Never fabricate artifact IDs, receipts, or human labels.\n- `completed` + `review_required` is a held result, not a failure.",
            "methodDigest": "sha256:273be9b7e95f5d0e8e34e88eb157c35459b531c0a0dee3c5fac18777e8ad47da",
            "harness": {
              "tools": true,
              "skills": true,
              "network": false,
              "sandbox": "read-only",
              "location": "in-process"
            },
            "registry": "sha256:406e9fb2e322403496f369df8267f7cc10b1008afe22fb4eb0e3b04d5fc5ef76",
            "domainPin": "sha256:2fad1391b39ddc524ce4ca80dbf72feb28ba3310f2c13574da0f30d0f1d8af11",
            "profileRefs": [
              "instruction_part:source-evidence@1",
              "agent_profile:release-research@1",
              "harness_profile:release-worker@1",
              "workflow_profile:release-workflow@1",
              "transfer_profile:release-transfer@1"
            ],
            "status": "preview",
            "initialTokens": 189,
            "digest": "sha256:fb6ac3ba7c76fc27b93a177629ec8a70473ea461bd4445adc39904d8557fd2dd"
          },
          "costs": [
            {
              "step": 1,
              "lookup": "method",
              "tokens": 76
            },
            {
              "step": 2,
              "lookup": "assertion and premises",
              "tokens": 260
            },
            {
              "step": 3,
              "lookup": "original passages",
              "tokens": 233
            },
            {
              "step": 4,
              "lookup": "auditor census",
              "tokens": 258
            },
            {
              "step": 5,
              "lookup": "corrected uses",
              "tokens": 756
            }
          ],
          "removed": {
            "status": "refused",
            "reason": "MISSING_TOOL",
            "active": [],
            "tools": [],
            "missing": [
              "inspect.read",
              "retrieve.evidence_units"
            ],
            "excluded": {
              "ingest.plan": "Separate producer",
              "admission": "KS decision outside this rehearsal",
              "approval": "Person only",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only",
              "inspect.read": "Harness cannot call tools",
              "retrieve.evidence_units": "Harness cannot call tools",
              "retrieve.explain": "Harness cannot call tools"
            }
          },
          "retired": {
            "status": "refused",
            "reason": "STALE_GUIDANCE",
            "active": [],
            "tools": [],
            "missing": [],
            "excluded": {
              "ingest.plan": "Separate producer",
              "admission": "KS decision outside this rehearsal",
              "approval": "Person only",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only"
            }
          }
        }
      ],
      "tests": [
        {
          "guidance": true,
          "route": "feature:dated-fact",
          "otherTenantHits": 0,
          "packet": "sha256:a4c97490ef03038dadfd4f85d365b5eeef9ff7a114b1a76b037715f57bcfa6a5"
        },
        {
          "guidance": false,
          "route": "abstain",
          "otherTenantHits": 0,
          "packet": "sha256:a4c97490ef03038dadfd4f85d365b5eeef9ff7a114b1a76b037715f57bcfa6a5"
        }
      ],
      "plan": {
        "slice": "sha256:615b5a076f586313f44541af3bc55b331bb65228091f323738718e373d632e4c",
        "subject": {
          "ref": "orbital-standard",
          "mode": "resolved",
          "entityId": "00000000-0000-4000-8000-000000000121",
          "kind": "model_offering"
        },
        "proposal": {
          "proposalId": "orbital-may",
          "belief": "disputed",
          "evidence": [
            {
              "runId": "domain-lab",
              "claimId": "quota-may",
              "locatorRef": "sha256:841209ff64960aec28a6dc5aaedbdd74affe1f8123c05159c704c0d77f665095",
              "role": "primary"
            }
          ],
          "dependsOn": [],
          "kind": "fact.assert_state",
          "subjectRef": "orbital-standard",
          "streamKind": "offering_limit",
          "scopeKey": "requests_per_minute|",
          "worldInterval": {
            "from": "2026-05-01T00:00:00Z",
            "to": null,
            "bounds": "[)"
          },
          "amount": 120,
          "unit": "rpm",
          "payload": {
            "limit_name": "requests_per_minute"
          },
          "temporalBasis": "explicit"
        },
        "locator": {
          "source": "quota-may",
          "digest": "sha256:35c562542f1ec787f32f6bdeaf387cc388f098055c3b1149ecba1145bb99b7d6",
          "start": 54,
          "end": 186
        },
        "expectations": [
          {
            "at": "2026-05-02",
            "k": 1,
            "rpm": 60
          },
          {
            "at": "2026-05-02",
            "k": 2,
            "rpm": 120
          }
        ],
        "previewDigest": "sha256:b51e5b6c0dabc72c8808195397c5b8d9708dc549871d8281481f2b909bd90f79",
        "status": "proposal only",
        "writes": 0
      },
      "example": {
        "subjectRef": "sample-only",
        "amount": 7,
        "unit": "rpm",
        "worldInterval": {
          "from": "2025-01-01"
        },
        "evidence": "link the primary passage"
      },
      "copied": "UNSUPPORTED_AMOUNT",
      "cards": [
        {
          "id": "feature:dated-fact",
          "matched": "feature:dated-fact",
          "reasons": [
            "limit",
            "history",
            "rate"
          ],
          "handle": "ingestion/dated-fact",
          "summary": "Resolve the offering first. Use valid time and knowledge sequence. A paraphrase can find prose but cannot establish what was known. Keep contrary summaries. Read entity.resolve, entity.at, facts.history_for_stream, facts.locators. Preview only via fact.assert_state. Next schema.slice ingestion/dated-fact"
        }
      ],
      "selection": {
        "mission": "ai-engineer",
        "stage": "compare",
        "question": "sdk-limit",
        "purpose": "preview",
        "head": "20261120120000",
        "catalog": "sha256:08b34bbc7003048f428d7fbf2649f36528373079ba8b54ff120872a84a0ac730",
        "budget": 2400,
        "inputDigest": "sha256:d73a8427d872627de10a941b1ff76924cb96f7c55fa97983c5703c80268abb2c",
        "strategy": "keyword@1",
        "chosen": [
          "feature:dated-fact"
        ],
        "expanded": [
          "feature:dated-fact",
          "rel:catalog.entity",
          "rel:evidence.locator",
          "rel:evidence.segment_support",
          "rel:temporal.segment",
          "rel:temporal.stream",
          "fn:api.entity_at(uuid,timestamptz,int8)",
          "fn:api.fact_locators(uuid,text,text)",
          "fn:api.resolve_entity(text)",
          "fn:temporal.assert_state(uuid,text,tstzrange,text,text,numeric,text,text,uuid,jsonb,uuid,uuid,text,uuid,text,text,text,uuid)",
          "q:entity.at",
          "q:entity.resolve",
          "q:facts.history_for_stream",
          "q:facts.locators"
        ],
        "sliceDigest": "sha256:bc0d6c22b0b42bc262feb10167b9159329b44d560301be3b1f3d681c40abe349",
        "tokens": 1266,
        "excluded": [
          "unselected features",
          "examples",
          "instances"
        ],
        "next": "Inspect signatures. Reauthorize online before any effect."
      },
      "slices": [
        {
          "schemaHead": "20261120120000",
          "slicer": "ingestion/dated-fact",
          "slicerVersion": 1,
          "slicerHash": "sha256:5f36ea1d7ae59f7806a4e317c2fe84d8db0fde84a98c19e39a0aea7884ffda67",
          "sliceHash": "sha256:615b5a076f586313f44541af3bc55b331bb65228091f323738718e373d632e4c",
          "tokens": 1266,
          "tokenCeiling": 1800,
          "text": "# ingestion/dated-fact @ 20261120120000\nDated limit or version change\n{\"feature\":\"dated-fact\",\"version\":1,\"schemaHead\":\"20261120120000\",\"profile\":\"ai-engineer@1.1.0-lab\",\"profileHash\":\"sha256:6a09f0cbd976ba86120bd82aa894bbb624cbe483c6612c4cbbcd3d4f6ddf92c3\",\"binding\":\"aiengineer-postgres@2.0.0\",\"sources\":[\"release note\",\"dated specification\"],\"decision\":\"Resolve the offering first. Use valid time and knowledge sequence. A paraphrase can find prose but cannot establish what was known. Keep contrary summaries.\",\"reads\":[\"entity.resolve\",\"entity.at\",\"facts.history_for_stream\",\"facts.locators\"],\"companions\":[\"exact UTF-8 capture digest and [start,end)\",\"claim and attribution\",\"knowledge sequence\"],\"warning\":\"History includes closed rows. Filter both clocks before disclosure. Current locators cannot prove historical support.\",\"write\":{\"scopes\":[\"ingestion\",\"ingestion-author\"],\"intent\":\"fact.assert_state\",\"fn\":\"temporal.assert_state\",\"targets\":[\"temporal.segment\",\"temporal.stream\"],\"fields\":[\"kind\",\"subjectRef\",\"proposalId\",\"streamKind\",\"scopeKey\",\"worldInterval\",\"temporalBasis\",\"amount\",\"unit\",\"payload\",\"evidence\",\"belief\"],\"stream\":\"offering_limit\",\"unit\":\"rpm\",\"payloadKey\":\"limit_name\",\"limitName\":\"requests_per_minute\",\"subjectKinds\":[\"model_offering\",\"compute_offering\"]},\"proof\":\"scripted lab only\"}\ncatalog.entity(id:uuid, tenant_id:uuid, kind:text, display_name:text, slug:text, summary:text?, lifecycle:text, merged_into_id:uuid?, projection_knowledge_seq:bigint?, created_by_receipt_id:uuid, created_at:timestamp with time zone, updated_at:timestamp with time zone, attributes:jsonb)\nevidence.locator(id:uuid, capture_id:uuid, media_type:text, selector:jsonb, selected_content_sha256:text?, normalized_value:text?, context_fingerprint:text?, extractor_name:text, extractor_version:text, extraction_params:jsonb, created_at:timestamp with time zone, tenant_id:uuid?, verification_contract_version:text?, representation_artifact_id:uuid?, selector_sha256:text?, selected_size_bytes:bigint?, occurrence_count:integer?, resolution_state:text?, normalization_policy:text?, resolution_version:text?, selector_kind:text, start_ms:integer?, end_ms:integer?, page_number:integer?)\nevidence.segment_support(id:uuid, tenant_id:uuid, segment_id:uuid?, event_occurrence_id:uuid?, claim_id:uuid, locator_id:uuid, role:text, k_from:bigint, k_to:bigint?)\ntemporal.segment(id:uuid, tenant_id:uuid, stream_id:uuid, valid_during:tstzrange, belief:text, temporal_basis:text, status:text?, amount:numeric(20,6)?, currency:character(3)?, unit:text?, ref_entity_id:uuid?, payload:jsonb, extent_id:uuid?, caused_by_event_id:uuid?, replaces_segment_id:uuid?, primary_claim_id:uuid?, k_from:bigint, k_to:bigint?, created_at:timestamp with time zone, revision_kind:text?, correction_reason:text?)\ntemporal.stream(id:uuid, tenant_id:uuid, kind:text, subject_entity_id:uuid?, subject_relationship_id:uuid?, scope_key:text, created_at:timestamp with time zone)\napi.entity_at(p_entity uuid, p_at timestamp with time zone = now(), p_k bigint = NULL::bigint) → TABLE(segment_id uuid, stream_kind text, scope_key text, valid_during tstzrange, status text, amount numeric, currency text, unit text, ref_entity_id uuid, ref_display_name text, payload jsonb, belief text, k_from bigint, k_to bigint)\napi.fact_locators(p_entity uuid, p_stream_kind text, p_scope_key text = NULL::text) → TABLE(segment_id uuid, scope_key text, amount numeric, currency text, unit text, status text, payload jsonb, valid_during tstzrange, claim_id uuid, claim_statement text, locator_id uuid, selector_kind text, selector jsonb, normalized_value text, capture_id uuid, captured_at timestamp with time zone, request_url text, source_url text, document_node_id uuid, unit_kind text, logical_key text)\napi.resolve_entity(p_text text) → TABLE(entity_id uuid, kind text, display_name text, score real)\ntemporal.assert_state(p_entity uuid, p_stream_kind text, p_valid_during tstzrange, p_scope_key text = ''::text, p_status text = NULL::text, p_amount numeric = NULL::numeric, p_currency text = NULL::text, p_unit text = NULL::text, p_ref_entity uuid = NULL::uuid, p_payload jsonb = '{}'::jsonb, p_extent uuid = NULL::uuid, p_claim uuid = NULL::uuid, p_temporal_basis text = 'explicit'::text, p_relationship uuid = NULL::uuid, p_belief text = 'accepted'::text, p_revision_kind text = NULL::text, p_correction_reason text = NULL::text, p_caused_by_event uuid = NULL::uuid) → uuid\nentity.at(entity_id:uuid, at:timestamptz, k?:bigint) — Facts for one entity at a world time as known at a knowledge seq\nentity.resolve(text:string) — Find entities by name, alias, or identifier\nfacts.history_for_stream(entity_id:uuid, stream_kind:string, scope_key?:string,null, limit?:integer, offset?:integer) — All segments on one entity stream slot, including closed history\nfacts.locators(entity_id:uuid, stream_kind:string, scope_key?:string,null) — A current fact with its claim, exact locator, capture and the typed unit it was read from\nWorkflow → Mission Control\nUser identity → Product service",
          "stubs": [],
          "linksOut": [
            {
              "name": "Workflow",
              "to": "Mission Control"
            },
            {
              "name": "User identity",
              "to": "Product service"
            }
          ],
          "characters": 5043
        }
      ],
      "question": {
        "id": "quota-after",
        "domain": "ai-engineer",
        "partition": "held-out",
        "question": "sdk-limit",
        "text": "What Standard project request quota applies to ORB-R1?",
        "at": "2026-05-02",
        "known": "2026-05-04",
        "tenant": "A",
        "named": "orbital-standard"
      },
      "packet": {
        "id": "quota-after",
        "question": "sdk-limit",
        "domain": "ai-engineer",
        "tenant": "A",
        "at": "2026-05-02",
        "known": "2026-05-04",
        "channel": "named",
        "kinds": [
          "raw"
        ],
        "runId": "sha256:f4361cb364ed5b5785da91f1154b43b29632d8fa552b772bdb6335498768a50b",
        "packet": "sha256:c0ce458ed05226e87475f69358ac61c518496addb998d94cdacc28a882908046",
        "abstain": null,
        "lookups": 3,
        "ranked": [
          {
            "source": "quota-may",
            "rank": 1,
            "projection": "quota-may/raw",
            "quoteDigest": "sha256:166393c806689af1a756ddc0b1ef6c95c31f55342aa8014a8a2ef8a08f7e535e",
            "channels": [
              [
                "named",
                1,
                null,
                null,
                null
              ]
            ]
          },
          {
            "source": "quota-apr",
            "rank": 2,
            "projection": "quota-apr/raw",
            "quoteDigest": "sha256:37751dbe4bcea7034f77afd4be8942a0a3ea534fb942604b793714b1fdf3a1ac",
            "channels": [
              [
                "named",
                2,
                null,
                null,
                null
              ]
            ]
          }
        ]
      },
      "earlierPacket": {
        "id": "quota-before",
        "question": "sdk-limit",
        "domain": "ai-engineer",
        "tenant": "A",
        "at": "2026-05-02",
        "known": "2026-05-02",
        "channel": "named",
        "kinds": [
          "raw"
        ],
        "runId": "sha256:69a5d587c39b73bf4afc35135170d493c0268f6592fb151aee09bdeb4d075b97",
        "packet": "sha256:c6b64ba72486fdc64c82c1ccd56337121a89ef3a66b8fd57ff236b04156c2bbc",
        "abstain": null,
        "lookups": 2,
        "ranked": [
          {
            "source": "quota-apr",
            "rank": 1,
            "projection": "quota-apr/raw",
            "quoteDigest": "sha256:37751dbe4bcea7034f77afd4be8942a0a3ea534fb942604b793714b1fdf3a1ac",
            "channels": [
              [
                "named",
                1,
                null,
                null,
                null
              ]
            ]
          }
        ]
      },
      "lead": "quota-may",
      "contrary": "blog",
      "judgment": {
        "author": "fixture-auditor",
        "role": "scripted review",
        "basis": "A community reading gives each agent its own pool. The dated project notice explicitly says parallel agents share it.",
        "assumptions": "Use the edition visible under both clocks",
        "uncertainty": "Synthetic sources only. No independent quality review.",
        "use": "restricted comparison only",
        "disposition": "provisional",
        "support": {
          "kind": "support_set",
          "id": "support/projectQuota/cp4-2",
          "version": "research-core.support_set.v2",
          "digest": "sha256:8eda0220008efe69bc609605c05c765a030ad233934838182f9ee8643c5861ea",
          "tenant": "A",
          "binding": "ai-engineer"
        }
      },
      "gap": {
        "id": "gap",
        "question": "sdk-enterprise",
        "textHits": 0,
        "retrievalAbstained": true,
        "exactHits": 0,
        "claim": "withheld"
      },
      "miss": {
        "id": "gap",
        "question": "sdk-enterprise",
        "domain": "ai-engineer",
        "tenant": "A",
        "at": "2026-05-04",
        "known": "2026-05-04",
        "channel": "text",
        "kinds": [
          "raw"
        ],
        "runId": "sha256:2f0bb17a7f010a311888a0bdd2e9785937c30a1b4ff0abd7be7746786302079d",
        "packet": "sha256:66786ef61bb6062ac3607c349873e526118da6eadd21c0335e77b7a9cbaf80da",
        "abstain": "top evidence matches 0 query terms; 2 required",
        "lookups": 1,
        "ranked": []
      },
      "checklist": [
        [
          "Integrity",
          "7 distinct captures, exact byte selectors"
        ],
        [
          "Support",
          "projectQuota, modelSnapshot, retryOwner, handoff, allocation"
        ],
        [
          "Attribution",
          "Orbital R1 · API change notice · Standard projects"
        ],
        [
          "Authority",
          "Provisional fixture. John retains approval. KS admission pending."
        ],
        [
          "Coverage",
          "5 matched after correction"
        ],
        [
          "Challenge",
          "A community reading gives each agent its own pool. The dated project notice explicitly says parallel agents share it."
        ]
      ],
      "comparisons": [
        {
          "id": "lookup-workflow",
          "question": "orchestration-retry",
          "channel": "exact",
          "targets": [
            "runbook",
            "sdk-retry"
          ],
          "ranks": [
            2,
            null
          ],
          "recallAt10": 0.5,
          "opens": 2,
          "lookups": 3,
          "packet": "sha256:49be61d5c73db192f050c2fb2821d038f8dc6ea2e648bb664b2a6ed7b5761bd2"
        },
        {
          "id": "lookup-workflow",
          "question": "orchestration-retry",
          "channel": "text",
          "targets": [
            "runbook",
            "sdk-retry"
          ],
          "ranks": [
            null,
            null
          ],
          "recallAt10": 0,
          "opens": 0,
          "lookups": 1,
          "packet": "sha256:e8979866a36753af947fb9d2c1d634d59bafbf1eb2496940889958fb3ba6b1a4"
        },
        {
          "id": "lookup-workflow",
          "question": "orchestration-retry",
          "channel": "relationship",
          "targets": [
            "runbook",
            "sdk-retry"
          ],
          "ranks": [
            4,
            3
          ],
          "recallAt10": 1,
          "opens": 4,
          "lookups": 5,
          "packet": "sha256:ef181176a03501f8325e37806619440b1cb88c61d79e6203263846ac4ac8272f"
        },
        {
          "id": "orchestrate",
          "question": "orchestration-retry",
          "channel": "exact",
          "targets": [
            "runbook",
            "sdk-retry"
          ],
          "ranks": [
            null,
            null
          ],
          "recallAt10": 0,
          "opens": 0,
          "lookups": 1,
          "packet": "sha256:3aebd77fe963db218f999eb012827f6227769a0a2e10efabc4d6375cd8cd06cc"
        },
        {
          "id": "orchestrate",
          "question": "orchestration-retry",
          "channel": "text",
          "targets": [
            "runbook",
            "sdk-retry"
          ],
          "ranks": [
            1,
            4
          ],
          "recallAt10": 1,
          "opens": 4,
          "lookups": 5,
          "packet": "sha256:141398687f4fe93f3743d3be22946a53d6e09347793c68d14169b12502c90389"
        },
        {
          "id": "orchestrate",
          "question": "orchestration-retry",
          "channel": "relationship",
          "targets": [
            "runbook",
            "sdk-retry"
          ],
          "ranks": [
            null,
            null
          ],
          "recallAt10": 0,
          "opens": 0,
          "lookups": 1,
          "packet": "sha256:a5d1fa7645018cc994a91a5f84e4cd3ec7939592cca98a730b2b2f9f6e5b7dd2"
        }
      ],
      "held": {
        "revision": {
          "revision": "answer/held",
          "body": "sha256:debba0a2ca6e2aa5d85feb1c5ccebb179a6e2796d1068a83c87ec4a7a5413360",
          "bundle": "sha256:dff8903f7d77d9cab16da34d4d0232a5bbd92ec0b855a9bbc3e31ebefea2badb"
        },
        "omitted": "modelSnapshot",
        "statement": "Loom 3.2 pins orbital-r1-2026-04-17 for R1.",
        "census": {
          "ok": true,
          "outcome": {
            "bodyDigest": "sha256:debba0a2ca6e2aa5d85feb1c5ccebb179a6e2796d1068a83c87ec4a7a5413360",
            "producerInventory": {
              "kind": "artifact",
              "id": "answer/held/ledger",
              "version": "cp4.bytes.v1",
              "digest": "sha256:a8ad97541a2277a4fd2b1dd7c6df42698a8f18c8af3b41db0d5158344a7dc586",
              "tenant": "A",
              "binding": "ai-engineer"
            },
            "auditorInventory": {
              "kind": "artifact",
              "id": "scan",
              "version": "cp4.bytes.v1",
              "digest": "sha256:2695cba1993c70744937f54ecce283a0a1b87a659cb9d1cbc8758d01c684d8b1",
              "tenant": "A",
              "binding": "ai-engineer"
            },
            "discoveredOccurrences": [
              "scan/0",
              "scan/1",
              "scan/2",
              "scan/3",
              "scan/4"
            ],
            "structuralCoverage": {
              "totalUnits": 5,
              "factualUnits": 5,
              "coveredFactualUnits": 4,
              "uncoveredFactual": [
                "findings/b1"
              ],
              "excluded": [],
              "misplaced": [],
              "explainedUnits": []
            },
            "reconciliation": {
              "matched": 4,
              "unexplainedProducerOnly": [],
              "unexplainedAuditorOnly": [
                "scan/1"
              ],
              "assertionDisagreements": [],
              "explained": []
            },
            "screening": [],
            "recall": {
              "label": "unmeasured",
              "reason": "Fixture grammar only"
            }
          },
          "holds": [
            "unexplained_auditor_only",
            "uncovered_factual_unit"
          ]
        },
        "missingJudgment": "projectQuota"
      },
      "revisions": [
        {
          "revision": "answer/1",
          "body": "On May 2 the known Standard project quota was 60 requests per minute.",
          "hash": "sha256:efd0ed99ac89598f6a9f9627a8667075647ed49b24f2061768dbd3aa9b1e0d07",
          "bundle": "sha256:a4a365347f0679a35567b555f62c5c0d86400d435b8bc9b0d4c9a0768749086e",
          "selection": "sha256:509d9cd644a29fcdf4b35127e1e49bda19237be444b1f71788dabebbbbca8a18",
          "span": {
            "basis": "utf16-code-units-v1",
            "start": 0,
            "end": 69
          },
          "anchor": {
            "type": "text",
            "line": 1
          },
          "assertion": "projectQuota/cp4-1",
          "support": "sha256:0575dbef5e0016ec3d75303f9960fe131cfa0dbe6c1c81b1a1d9b8165ba91644",
          "opened": [
            {
              "case": "quota-before",
              "packet": "sha256:c6b64ba72486fdc64c82c1ccd56337121a89ef3a66b8fd57ff236b04156c2bbc",
              "rank": 1,
              "source": "quota-apr",
              "role": "required"
            }
          ]
        },
        {
          "revision": "answer/2",
          "body": "The Orbital R1 Standard project shares 120 requests per minute across agents.\nLoom 3.2 pins orbital-r1-2026-04-17 for R1.\nWhen the workflow owns backoff, the SDK setting is max_retries=0.\nThe coordinator checkpoints the call ID. The worker checks the receipt before dispatching again.\nTwo workers at 60 rpm each fit the shared project quota.",
          "hash": "sha256:debba0a2ca6e2aa5d85feb1c5ccebb179a6e2796d1068a83c87ec4a7a5413360",
          "bundle": "sha256:b0a33da1d2437882a067275da65133445f91b70084787e03f852d9aee5e51ec7",
          "selection": "sha256:f749ea0add26aca2eb43c24e10422d00e6a8f33b97b16dd0f8facdbf7a033529",
          "span": {
            "basis": "utf16-code-units-v1",
            "start": 0,
            "end": 77
          },
          "anchor": {
            "type": "text",
            "line": 1
          },
          "assertion": "projectQuota/cp4-2",
          "support": "sha256:8eda0220008efe69bc609605c05c765a030ad233934838182f9ee8643c5861ea",
          "opened": [
            {
              "case": "quota-after",
              "packet": "sha256:c0ce458ed05226e87475f69358ac61c518496addb998d94cdacc28a882908046",
              "rank": 1,
              "source": "quota-may",
              "role": "required"
            },
            {
              "case": "quota-dispute",
              "packet": "sha256:f68c6520ecb309ce93699404e56a891f9a01ad5ad87efd147e582a4a814369ac",
              "rank": 1,
              "source": "blog",
              "role": "contrary"
            }
          ]
        },
        {
          "revision": "comparison/2",
          "body": "{\"allocation\":{\"statement\":\"Two workers at 60 rpm each fit the shared project quota.\",\"value\":{\"type\":\"text\",\"value\":\"Two workers at 60 rpm each fit the shared project quota.\"}},\"handoff\":{\"statement\":\"The coordinator checkpoints the call ID. The worker checks the receipt before dispatching again.\",\"value\":{\"type\":\"text\",\"value\":\"The coordinator checkpoints the call ID. The worker checks the receipt before dispatching again.\"}},\"modelSnapshot\":{\"statement\":\"Loom 3.2 pins orbital-r1-2026-04-17 for R1.\",\"value\":{\"type\":\"text\",\"value\":\"Loom 3.2 pins orbital-r1-2026-04-17 for R1.\"}},\"projectQuota\":{\"statement\":\"The Orbital R1 Standard project shares 120 requests per minute across agents.\",\"value\":{\"amount\":\"120\",\"type\":\"quantity\",\"unit\":\"rpm\"}},\"retryOwner\":{\"statement\":\"When the workflow owns backoff, the SDK setting is max_retries=0.\",\"value\":{\"type\":\"text\",\"value\":\"When the workflow owns backoff, the SDK setting is max_retries=0.\"}}}",
          "hash": "sha256:4d42cf159f58458a02b74d93e666cf5ae1138bc35670b53abb828629bdb3b301",
          "bundle": "sha256:e8d9b345ba4271f4751baf9eae69ba0ac4a39328d60629fee29750c4e37edf3e",
          "selection": "sha256:f749ea0add26aca2eb43c24e10422d00e6a8f33b97b16dd0f8facdbf7a033529",
          "span": {
            "basis": "utf16-code-units-v1",
            "start": 601,
            "end": 750
          },
          "anchor": {
            "type": "structured",
            "pointer": "/projectQuota",
            "valueType": "quantity"
          },
          "assertion": "projectQuota/cp4-2",
          "support": "sha256:8eda0220008efe69bc609605c05c765a030ad233934838182f9ee8643c5861ea",
          "opened": [
            {
              "case": "quota-after",
              "packet": "sha256:c0ce458ed05226e87475f69358ac61c518496addb998d94cdacc28a882908046",
              "rank": 1,
              "source": "quota-may",
              "role": "required"
            },
            {
              "case": "quota-dispute",
              "packet": "sha256:f68c6520ecb309ce93699404e56a891f9a01ad5ad87efd147e582a4a814369ac",
              "rank": 1,
              "source": "blog",
              "role": "contrary"
            }
          ]
        }
      ],
      "investigation": [
        {
          "case": "quota-before",
          "question": "sdk-limit",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:6d5f38ee2a954df6be879fe9bdfc69e3172f77c489f91325c80053f0ac42b69a",
          "stop": "located"
        },
        {
          "case": "quota-after",
          "question": "sdk-limit",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:a6ee58648f1bccc16a8143c218bc84508acb24ccfed69fd25704bf272e182a35",
          "stop": "located"
        },
        {
          "case": "quota-dispute",
          "question": "sdk-limit",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:0035a352b96da6009183718def887bc4f3b48cac8450e06b282def47173707ee",
          "stop": "located"
        },
        {
          "case": "model-pin",
          "question": "model-pin",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:ca06dfd26aeeeaccdc41e3876501849f360913ab8e9800f80d82473aec866384",
          "stop": "located"
        },
        {
          "case": "orchestrate",
          "question": "orchestration-retry",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:445e1e3f59ceae3b42f0d969fd83abd98c91c6e3ff46b785522d0c044b5ae8da",
          "stop": "located"
        },
        {
          "case": "orchestrate",
          "question": "orchestration-retry",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:8478c8452cb977314b5f5cd844795d22d01ba49a3da5ccc0c9d6aefde132a257",
          "stop": "located"
        },
        {
          "case": "fanout",
          "question": "fanout",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [
            "projectQuota/cp4-2"
          ],
          "receipt": "sha256:aa9d0065a174e71ef1a37696b72fa6f7a55aea9565a4f10532662b2f295a5477",
          "stop": "located"
        },
        {
          "case": "gap",
          "question": "sdk-enterprise",
          "accept": "Direct evidence for requested scope",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:ba37e6e0fa596b58acfbebdd2f8118660145f0c0a4624fd494eea701f55e7557",
          "stop": "top evidence matches 0 query terms; 2 required"
        },
        {
          "case": "gap",
          "question": "sdk-enterprise",
          "accept": "Direct evidence for requested scope",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:ce17474f5217b23fcbd5b9987aae64d63ef6d9bd17b4a58a2abaad45367128e9",
          "stop": "top evidence matches 0 query terms; 2 required"
        }
      ],
      "before": {
        "schemaVersion": "research-core.assertion.v2",
        "id": "projectQuota/cp4-1",
        "tenant": "A",
        "binding": "ai-engineer",
        "logicalId": "projectQuota",
        "proposition": "On May 2 the known Standard project quota was 60 requests per minute.",
        "kind": "source_report",
        "value": {
          "type": "quantity",
          "amount": "60",
          "unit": "rpm"
        },
        "subject": "ORB-R1",
        "object": null,
        "qualifiers": {
          "profile": "engineering.v2",
          "entity": "ORB-R1",
          "population": null,
          "time": {
            "from": "2026-04-01T00:00:00Z",
            "to": null,
            "asOf": "2026-05-02T00:00:00Z"
          },
          "unit": "rpm",
          "jurisdiction": null,
          "baseline": null,
          "negation": false,
          "modality": "asserted",
          "comparison": null,
          "runtime": null,
          "softwareVersion": null,
          "configuration": null,
          "benchmarkEnvironment": null,
          "denominator": null,
          "repositoryCommit": null
        },
        "riskReasons": [],
        "producer": {
          "kind": "standalone",
          "installationId": "offline",
          "applicationId": "ai-engineer",
          "tenantId": "A",
          "issuer": "fixture",
          "subject": "script",
          "mission": null,
          "recoveryAuthorityRef": null,
          "invocationId": "cp4/quota-before/projectQuota",
          "authenticatedAt": "2026-05-02T00:00:00Z"
        },
        "premises": []
      },
      "after": {
        "schemaVersion": "research-core.assertion.v2",
        "id": "projectQuota/cp4-2",
        "tenant": "A",
        "binding": "ai-engineer",
        "logicalId": "projectQuota",
        "proposition": "The Orbital R1 Standard project shares 120 requests per minute across agents.",
        "kind": "source_report",
        "value": {
          "type": "quantity",
          "amount": "120",
          "unit": "rpm"
        },
        "subject": "ORB-R1",
        "object": null,
        "qualifiers": {
          "profile": "engineering.v2",
          "entity": "ORB-R1",
          "population": null,
          "time": {
            "from": "2026-05-01T00:00:00Z",
            "to": null,
            "asOf": "2026-05-04T00:00:00Z"
          },
          "unit": "rpm",
          "jurisdiction": null,
          "baseline": null,
          "negation": false,
          "modality": "asserted",
          "comparison": null,
          "runtime": null,
          "softwareVersion": null,
          "configuration": null,
          "benchmarkEnvironment": null,
          "denominator": null,
          "repositoryCommit": null
        },
        "riskReasons": [],
        "producer": {
          "kind": "standalone",
          "installationId": "offline",
          "applicationId": "ai-engineer",
          "tenantId": "A",
          "issuer": "fixture",
          "subject": "script",
          "mission": null,
          "recoveryAuthorityRef": null,
          "invocationId": "cp4/quota-after/projectQuota",
          "authenticatedAt": "2026-05-04T00:00:00Z"
        },
        "premises": []
      },
      "priorUses": [
        "answer/1/o0"
      ],
      "receipts": {
        "interrupt": "sha256:509d9cd644a29fcdf4b35127e1e49bda19237be444b1f71788dabebbbbca8a18",
        "resume": "sha256:509d9cd644a29fcdf4b35127e1e49bda19237be444b1f71788dabebbbbca8a18",
        "route": "sha256:d73a8427d872627de10a941b1ff76924cb96f7c55fa97983c5703c80268abb2c",
        "preview": "sha256:b51e5b6c0dabc72c8808195397c5b8d9708dc549871d8281481f2b909bd90f79",
        "reader": "sha256:c0ce458ed05226e87475f69358ac61c518496addb998d94cdacc28a882908046",
        "assessment": "sha256:85f35ba0ca6a4e043980fe44b835b8c6329b267d01755b4a80418405a532c2de"
      },
      "failed": [
        "SHARED_QUOTA_EXCEEDED",
        "NESTED_RETRY"
      ],
      "result": {
        "shares": [
          60,
          60
        ],
        "pin": "Loom 3.2 sends orbital-r1-2026-04-17 when the workflow pins R1. The rolling orbital-latest alias can change between runs.",
        "retry": "A 429 response retries twice by default. Set max_retries=0 when the workflow owns backoff and reuse the request key on resume.",
        "recovery": "The coordinator checkpoints the tool call ID before handing off. On resume the worker looks up the receipt before dispatching the tool again."
      },
      "findings": [
        {
          "question": "sdk-limit",
          "statement": "The Orbital R1 Standard project shares 120 requests per minute across agents.",
          "links": [
            "quota-may",
            "blog"
          ],
          "assessment": "A community reading gives each agent its own pool. The dated project notice explicitly says parallel agents share it."
        },
        {
          "question": "model-pin",
          "statement": "Loom 3.2 pins orbital-r1-2026-04-17 for R1.",
          "links": [
            "sdk-pin"
          ],
          "assessment": "Reopened sdk-pin for model-pin"
        },
        {
          "question": "orchestration-retry",
          "statement": "When the workflow owns backoff, the SDK setting is max_retries=0.",
          "links": [
            "sdk-retry"
          ],
          "assessment": "Reopened sdk-retry for orchestration-retry"
        },
        {
          "question": "orchestration-retry",
          "statement": "The coordinator checkpoints the call ID. The worker checks the receipt before dispatching again.",
          "links": [
            "runbook"
          ],
          "assessment": "Reopened runbook for orchestration-retry"
        },
        {
          "question": "fanout",
          "statement": "Two workers at 60 rpm each fit the shared project quota.",
          "links": [
            "fanout",
            "quota-may"
          ],
          "assessment": "Reopened fanout, quota-may for fanout"
        }
      ]
    },
    {
      "domain": "biotech",
      "pin": {
        "version": "biotech-schema-v2.4.0",
        "releaseDigest": "sha256:126973f3f89d765e9acd125d978cd9d69fe5328fe8b957af60866fcab6d330e3",
        "sdlLF": "sha256:00c40c26d5db16398dd00d1a4350082a7f58f98f09c68e4bbd002cdcff20f641",
        "types": [
          "Product",
          "ProductVariant",
          "Package",
          "LabelVersion",
          "IngredientMaterial",
          "ChemicalSubstance",
          "Study",
          "StudyArm",
          "InterventionComponent",
          "OutcomeDefinition",
          "StudyResult",
          "MerchantListing"
        ],
        "relations": [
          "HAS_VARIANT",
          "HAS_PACKAGE",
          "HAS_LABEL_VERSION",
          "DECLARES_COMPONENT",
          "REALIZES_SUBSTANCE",
          "HAS_ARM",
          "HAS_COMPONENT",
          "ADMINISTERS",
          "RESULT_FOR_ARM"
        ],
        "historySubjects": [
          "glen"
        ],
        "historyType": "LabelVersion"
      },
      "jobs": [
        {
          "chat": "sha256:808a4d1a95f202fc40ff7bc4830cb18731b42b60137974193ac5f599511e12aa",
          "stage": "sha256:808a4d1a95f202fc40ff7bc4830cb18731b42b60137974193ac5f599511e12aa",
          "settings": {
            "role": "ingestion",
            "domain": "biotech",
            "standing": "Keep source IDs exact and explain disagreements.",
            "skill": "knowledge-ingest@1.3.0",
            "tools": [
              {
                "operation": "schema.search",
                "tool": "knowledge_inspect",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "query"
                ]
              },
              {
                "operation": "schema.get",
                "tool": "knowledge_inspect",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "id"
                ]
              },
              {
                "operation": "retrieve.evidence_units",
                "tool": "knowledge_retrieve",
                "action": "knowledge.read",
                "requires": null,
                "required": []
              }
            ],
            "deny": [
              "self-approval",
              "apply",
              "publication"
            ],
            "outputs": [
              "candidate",
              "placement plan",
              "expected questions",
              "proposed change",
              "preview digest"
            ],
            "route": "research/trial + research/label",
            "active": [
              "knowledge-ingest@1.3.0",
              "sha256:126973f3f89d765e9acd125d978cd9d69fe5328fe8b957af60866fcab6d330e3"
            ],
            "excluded": {
              "ingest.apply": "Proposal scope only",
              "approval": "John or an authorized person must decide",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only",
              "ingest.plan": "Read-only SDL projection"
            },
            "method": "## The proposal rule (overrides every shortcut)\n\n1. **Cite or stage.** Every fact/relationship/event proposal cites ≥ 1 `{ runId, claimId }` from a sealed run.\n   Anything you cannot cite becomes `candidate.stage` with a `reason`, or is left out.\n2. **Declare time twice.** Every fact has a `worldInterval` (`from` required) and a `temporalBasis`\n   (`explicit` with an `extent` quoting the date; `observation_bounded` when the source only proves \"true when captured\").\n   Knowledge time is handled by the executor.",
            "methodDigest": "sha256:8411497e7071509fc379a78b8ce98a50b3f5e04b0e439bc2054a06e4a0dcf095",
            "harness": {
              "tools": true,
              "skills": true,
              "network": false,
              "sandbox": "read-only",
              "location": "in-process"
            },
            "registry": "sha256:406e9fb2e322403496f369df8267f7cc10b1008afe22fb4eb0e3b04d5fc5ef76",
            "domainPin": "sha256:86f83ff442a952e619ba3e832b84f78cbd805271afa2981cec0840f03db84345",
            "profileRefs": [
              "instruction_part:source-evidence@1",
              "agent_profile:release-research@1",
              "harness_profile:release-worker@1",
              "workflow_profile:release-workflow@1",
              "transfer_profile:release-transfer@1"
            ],
            "status": "preview",
            "initialTokens": 172,
            "digest": "sha256:808a4d1a95f202fc40ff7bc4830cb18731b42b60137974193ac5f599511e12aa"
          },
          "costs": [
            {
              "step": 1,
              "lookup": "method",
              "tokens": 130
            },
            {
              "step": 2,
              "lookup": "route card",
              "tokens": 91
            },
            {
              "step": 3,
              "lookup": "authorized slice",
              "tokens": 395
            },
            {
              "step": 4,
              "lookup": "optional example",
              "tokens": 18
            }
          ],
          "removed": {
            "status": "refused",
            "reason": "MISSING_TOOL",
            "active": [],
            "tools": [],
            "missing": [
              "schema.search",
              "schema.get"
            ],
            "excluded": {
              "ingest.apply": "Proposal scope only",
              "approval": "John or an authorized person must decide",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only",
              "schema.search": "Harness cannot call tools",
              "schema.get": "Harness cannot call tools",
              "ingest.plan": "Harness cannot call tools",
              "retrieve.evidence_units": "Harness cannot call tools"
            }
          },
          "retired": {
            "status": "refused",
            "reason": "STALE_GUIDANCE",
            "active": [],
            "tools": [],
            "missing": [],
            "excluded": {
              "ingest.apply": "Proposal scope only",
              "approval": "John or an authorized person must decide",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only",
              "ingest.plan": "Read-only SDL projection"
            }
          }
        },
        {
          "chat": "sha256:6bd7f5e2b2eb1fcdfe3fa83bc35c25aa02d034281095de7719e64d25b894b771",
          "stage": "sha256:6bd7f5e2b2eb1fcdfe3fa83bc35c25aa02d034281095de7719e64d25b894b771",
          "settings": {
            "role": "retrieval",
            "domain": "biotech",
            "standing": "Keep source IDs exact and explain disagreements.",
            "skill": "knowledge-retrieval-and-evidence@1.3.0",
            "tools": [
              {
                "operation": "retrieve.query",
                "tool": "knowledge_retrieve",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "intent"
                ]
              },
              {
                "operation": "retrieve.evidence_units",
                "tool": "knowledge_retrieve",
                "action": "knowledge.read",
                "requires": null,
                "required": []
              },
              {
                "operation": "inspect.read",
                "tool": "knowledge_inspect",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "captureId"
                ]
              }
            ],
            "deny": [
              "producer transcript",
              "answer key",
              "content changes",
              "publication"
            ],
            "outputs": [
              "frozen packet",
              "ranked references",
              "exact passage",
              "gaps and reasons"
            ],
            "route": "Scoped history → ranked passages → original bytes → abstain on gaps",
            "active": [
              "knowledge-retrieval-and-evidence@1.3.0",
              "sha256:126973f3f89d765e9acd125d978cd9d69fe5328fe8b957af60866fcab6d330e3"
            ],
            "excluded": {
              "retrieve.replay": "No installed citation custody",
              "retrieve.run": "No configured gateway. Ranking runs in a local double.",
              "ingest.plan": "Fresh reader has no producer access",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only"
            },
            "method": "- Use `retrieve.query` for an authorized named query. Inspect `ks describe operation:retrieve.query` on the executor connection or use `knowledge_describe` if connected through the gateway. Supply the named intent and typed filters. A named history query can answer what was known on a date without an embedding.",
            "methodDigest": "sha256:97b8ef77ada1b9c69e43aa538221839358e1955976576e88eedeb8a900fa09b3",
            "harness": {
              "tools": true,
              "skills": true,
              "network": false,
              "sandbox": "read-only",
              "location": "in-process"
            },
            "registry": "sha256:406e9fb2e322403496f369df8267f7cc10b1008afe22fb4eb0e3b04d5fc5ef76",
            "domainPin": "sha256:86f83ff442a952e619ba3e832b84f78cbd805271afa2981cec0840f03db84345",
            "profileRefs": [
              "instruction_part:source-evidence@1",
              "agent_profile:release-research@1",
              "harness_profile:release-worker@1",
              "workflow_profile:release-workflow@1",
              "transfer_profile:release-transfer@1"
            ],
            "status": "preview",
            "initialTokens": 194,
            "digest": "sha256:6bd7f5e2b2eb1fcdfe3fa83bc35c25aa02d034281095de7719e64d25b894b771"
          },
          "costs": [
            {
              "step": 1,
              "lookup": "method",
              "tokens": 78
            },
            {
              "step": 2,
              "lookup": "scoped question",
              "tokens": 57
            },
            {
              "step": 3,
              "lookup": "ranked packet",
              "tokens": 182
            },
            {
              "step": 4,
              "lookup": "exact passage",
              "tokens": 119
            },
            {
              "step": 5,
              "lookup": "gap search",
              "tokens": 619
            }
          ],
          "removed": {
            "status": "refused",
            "reason": "MISSING_TOOL",
            "active": [],
            "tools": [],
            "missing": [
              "retrieve.query",
              "retrieve.evidence_units"
            ],
            "excluded": {
              "retrieve.replay": "No installed citation custody",
              "retrieve.run": "No configured gateway. Ranking runs in a local double.",
              "ingest.plan": "Fresh reader has no producer access",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only",
              "retrieve.query": "Harness cannot call tools",
              "retrieve.evidence_units": "Harness cannot call tools",
              "inspect.read": "Harness cannot call tools"
            }
          },
          "retired": {
            "status": "refused",
            "reason": "STALE_GUIDANCE",
            "active": [],
            "tools": [],
            "missing": [],
            "excluded": {
              "retrieve.replay": "No installed citation custody",
              "retrieve.run": "No configured gateway. Ranking runs in a local double.",
              "ingest.plan": "Fresh reader has no producer access",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only"
            }
          }
        },
        {
          "chat": "sha256:3962c6a6a52eac7df37176dcce7cc021296d401711c0166ce0ef265a1737263f",
          "stage": "sha256:3962c6a6a52eac7df37176dcce7cc021296d401711c0166ce0ef265a1737263f",
          "settings": {
            "role": "review",
            "domain": "biotech",
            "standing": "Keep source IDs exact and explain disagreements.",
            "skill": "knowledge-verification@1.5.0",
            "tools": [
              {
                "operation": "inspect.read",
                "tool": "knowledge_inspect",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "captureId"
                ]
              },
              {
                "operation": "retrieve.evidence_units",
                "tool": "knowledge_retrieve",
                "action": "knowledge.read",
                "requires": null,
                "required": []
              },
              {
                "operation": "retrieve.explain",
                "tool": "knowledge_retrieve",
                "action": "knowledge.read",
                "requires": null,
                "required": [
                  "runId"
                ]
              }
            ],
            "deny": [
              "producer privileges",
              "approval",
              "admission",
              "publication"
            ],
            "outputs": [
              "assessment by dimension",
              "uncovered claims",
              "review recommendation"
            ],
            "route": "Check each use, contrary passage and uncovered finding. Hold for a person.",
            "active": [
              "knowledge-verification@1.5.0",
              "sha256:126973f3f89d765e9acd125d978cd9d69fe5328fe8b957af60866fcab6d330e3"
            ],
            "excluded": {
              "ingest.plan": "Separate producer",
              "admission": "KS decision outside this rehearsal",
              "approval": "Person only",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only"
            },
            "method": "## Non-negotiable rules\n\n- Never treat display excerpts as selectors.\n- Never retry with the producer deployment.\n- Never call provider SDKs directly for admitted verification.\n- Never fabricate artifact IDs, receipts, or human labels.\n- `completed` + `review_required` is a held result, not a failure.",
            "methodDigest": "sha256:273be9b7e95f5d0e8e34e88eb157c35459b531c0a0dee3c5fac18777e8ad47da",
            "harness": {
              "tools": true,
              "skills": true,
              "network": false,
              "sandbox": "read-only",
              "location": "in-process"
            },
            "registry": "sha256:406e9fb2e322403496f369df8267f7cc10b1008afe22fb4eb0e3b04d5fc5ef76",
            "domainPin": "sha256:86f83ff442a952e619ba3e832b84f78cbd805271afa2981cec0840f03db84345",
            "profileRefs": [
              "instruction_part:source-evidence@1",
              "agent_profile:release-research@1",
              "harness_profile:release-worker@1",
              "workflow_profile:release-workflow@1",
              "transfer_profile:release-transfer@1"
            ],
            "status": "preview",
            "initialTokens": 188,
            "digest": "sha256:3962c6a6a52eac7df37176dcce7cc021296d401711c0166ce0ef265a1737263f"
          },
          "costs": [
            {
              "step": 1,
              "lookup": "method",
              "tokens": 76
            },
            {
              "step": 2,
              "lookup": "assertion and premises",
              "tokens": 440
            },
            {
              "step": 3,
              "lookup": "original passages",
              "tokens": 343
            },
            {
              "step": 4,
              "lookup": "auditor census",
              "tokens": 261
            },
            {
              "step": 5,
              "lookup": "corrected uses",
              "tokens": 1040
            }
          ],
          "removed": {
            "status": "refused",
            "reason": "MISSING_TOOL",
            "active": [],
            "tools": [],
            "missing": [
              "inspect.read",
              "retrieve.evidence_units"
            ],
            "excluded": {
              "ingest.plan": "Separate producer",
              "admission": "KS decision outside this rehearsal",
              "approval": "Person only",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only",
              "inspect.read": "Harness cannot call tools",
              "retrieve.evidence_units": "Harness cannot call tools",
              "retrieve.explain": "Harness cannot call tools"
            }
          },
          "retired": {
            "status": "refused",
            "reason": "STALE_GUIDANCE",
            "active": [],
            "tools": [],
            "missing": [],
            "excluded": {
              "ingest.plan": "Separate producer",
              "admission": "KS decision outside this rehearsal",
              "approval": "Person only",
              "assert.promotion_decision": "Person only",
              "assert.review_decision": "Person only",
              "transform.decision": "Person only"
            }
          }
        }
      ],
      "tests": [
        {
          "guidance": true,
          "route": "feature:label + feature:trial",
          "otherTenantHits": 0,
          "packet": "sha256:65c384eca52ee9142aeb4f214e5911f660ad034b4682608cf066734c7de09619"
        },
        {
          "guidance": false,
          "route": "abstain",
          "otherTenantHits": 0,
          "packet": "sha256:65c384eca52ee9142aeb4f214e5911f660ad034b4682608cf066734c7de09619"
        }
      ],
      "plan": {
        "target": "LabelVersion → IngredientMaterial → ChemicalSubstance",
        "product": {
          "amount": 100,
          "unit": "mg",
          "material": "bisglycinate",
          "form": "capsules"
        },
        "trial": {
          "amount": 100,
          "unit": "mg",
          "material": "citrate",
          "form": "sachet"
        },
        "expected": [
          "label-edition",
          "compound-identity",
          "trial-equivalence"
        ],
        "locator": {
          "representationId": "fd9c867a-fbf1-5f7e-a935-89fcd122c1f4",
          "sectionPath": [
            "Glen Mineral · 60 capsules · label rev 2"
          ],
          "startOffset": 44,
          "endOffset": 170,
          "quoteDigest": "sha256:6b94139feebe0092cc2d9a3520112c16fda31a81c232ab43f956a10f67e7a5d0"
        },
        "slice": "sha256:89f6a9de1214f96070f5b30413fbaf1fa93a01e854c4461e1d10d77dbfcdd66f",
        "status": "read-only comparison",
        "previewDigest": "sha256:dc2c32be96d3fd2d0be4441d4d6626d3c6857259598da6c90d316db58b098138",
        "writes": 0
      },
      "example": {
        "subjectRef": "sample-only",
        "amount": 7,
        "unit": "mg",
        "form": "capsules"
      },
      "copied": "UNSUPPORTED_AMOUNT",
      "cards": [
        {
          "id": "feature:trial",
          "matched": "feature:trial",
          "reasons": [
            "trial",
            "intervention"
          ],
          "handle": "research/trial",
          "summary": "Separate the administered material, comparator, endpoint and subgroup."
        },
        {
          "id": "feature:label",
          "matched": "feature:label",
          "reasons": [
            "label"
          ],
          "handle": "research/label",
          "summary": "Preserve pack, serving, ingredient identity and amount basis."
        }
      ],
      "selection": {
        "mission": "biotech",
        "stage": "compare",
        "question": "trial-equivalence",
        "purpose": "read",
        "head": "sha256:126973f3f89d765e9acd125d978cd9d69fe5328fe8b957af60866fcab6d330e3",
        "catalog": "sha256:ddcd713796f7af42ea944f93b84056088819c491e2da2d1cb2adfd6f270b3a5e",
        "budget": 2400,
        "inputDigest": "sha256:c896a78e8bf999cf4190989f60f579ce4fd5c109f7c968f12c4f13ce66c3f16e",
        "strategy": "keyword@1",
        "chosen": [
          "feature:label",
          "feature:trial"
        ],
        "expanded": [
          "feature:label",
          "node_type:LabelVersion",
          "relationship_type:ComponentLineProperties",
          "node_type:IngredientMaterial",
          "node_type:ChemicalSubstance",
          "feature:trial",
          "node_type:Study",
          "node_type:StudyArm",
          "node_type:InterventionComponent",
          "node_type:StudyResult"
        ],
        "sliceDigest": "sha256:89f6a9de1214f96070f5b30413fbaf1fa93a01e854c4461e1d10d77dbfcdd66f",
        "tokens": 290,
        "excluded": [
          "unselected features",
          "examples",
          "instances"
        ],
        "next": "Inspect signatures. Reauthorize online before any effect."
      },
      "slices": [
        {
          "text": "Preserve pack, serving, ingredient identity and amount basis. Read only.\nLabelVersion(uid: String!, labelVersionCode: String, contentDigest: String!, servingSizeValue: Float, servingSizeUnit: String, components: [DeclaredComponentTarget!]!)\nComponentLineProperties(amount: Float, unitCode: String, amountReferent: AmountReferent, massBasis: MassBasis, amountBasis: AmountBasis)\nIngredientMaterial(uid: String!, materialKind: MaterialKind!, formDescriptor: String, substances: [ChemicalSubstance!]!)\nChemicalSubstance(uid: String!, name: String, substanceClass: SubstanceClass)",
          "sliceHash": "sha256:3cad81cf015ef8a17b2889a9d8985d273ebcf58f78252d9575fe0e9a0b35309a",
          "schemaHead": "sha256:126973f3f89d765e9acd125d978cd9d69fe5328fe8b957af60866fcab6d330e3",
          "tokenCeiling": 1000
        },
        {
          "text": "Separate the administered material, comparator, endpoint and subgroup. Read only.\nStudy(uid: String!, studyKind: StudyKind!, arms: [StudyArm!]!, outcomes: [OutcomeDefinition!]!)\nStudyArm(uid: String!, armKey: String!, components: [InterventionComponent!]!)\nInterventionComponent(materialTextVerbatim: String!, quantity: Float, unitCode: String, massBasis: MassBasis, quantityBasis: AmountBasis, dosageForm: String, administers: [AdministeredMaterial!]!)\nStudyResult(analysisPopulation: AnalysisSetKind, subgroupLabel: String, comparatorArmKey: String, outcome: [OutcomeDefinition!]!)",
          "sliceHash": "sha256:e0b1eea6aa033134082cb5de86bcbb72c8370723c9c0d4766120b9b82f41839b",
          "schemaHead": "sha256:126973f3f89d765e9acd125d978cd9d69fe5328fe8b957af60866fcab6d330e3",
          "tokenCeiling": 1000
        }
      ],
      "question": {
        "id": "new-label",
        "domain": "biotech",
        "partition": "held-out",
        "question": "label-edition",
        "text": "What ingredient form and serving amount does GLEN-60 declare?",
        "at": "2026-05-02",
        "known": "2026-05-04",
        "tenant": "A",
        "named": "glen"
      },
      "packet": {
        "id": "new-label",
        "question": "label-edition",
        "domain": "biotech",
        "tenant": "A",
        "at": "2026-05-02",
        "known": "2026-05-04",
        "channel": "named",
        "kinds": [
          "raw"
        ],
        "runId": "sha256:a54d6e5eb243d2028209c69547379c4c606330f2e6899074aaf646496824fe22",
        "packet": "sha256:40c6d3da5701fa3f9e4de9149ac8b84afc7833d0965d2f471c7235d609e4c2ef",
        "abstain": null,
        "lookups": 3,
        "ranked": [
          {
            "source": "label-v2",
            "rank": 1,
            "projection": "label-v2/raw",
            "quoteDigest": "sha256:6b94139feebe0092cc2d9a3520112c16fda31a81c232ab43f956a10f67e7a5d0",
            "channels": [
              [
                "named",
                1,
                null,
                null,
                null
              ]
            ]
          },
          {
            "source": "label-v1",
            "rank": 2,
            "projection": "label-v1/raw",
            "quoteDigest": "sha256:37a1c670e199faea00938566e28caa5126d769b629c6f780fc2aa51b5076b9c0",
            "channels": [
              [
                "named",
                2,
                null,
                null,
                null
              ]
            ]
          }
        ]
      },
      "earlierPacket": {
        "id": "old-label",
        "question": "label-edition",
        "domain": "biotech",
        "tenant": "A",
        "at": "2026-05-02",
        "known": "2026-05-02",
        "channel": "named",
        "kinds": [
          "raw"
        ],
        "runId": "sha256:a7ad9a1f022216ad38db002baf3b3299b403c8bdf2af7e301fb3d285156014f3",
        "packet": "sha256:ca63d206cd067fc4a1528960309ebb49693542e53584025f8e608b5f2804f5eb",
        "abstain": null,
        "lookups": 2,
        "ranked": [
          {
            "source": "label-v1",
            "rank": 1,
            "projection": "label-v1/raw",
            "quoteDigest": "sha256:37a1c670e199faea00938566e28caa5126d769b629c6f780fc2aa51b5076b9c0",
            "channels": [
              [
                "named",
                1,
                null,
                null,
                null
              ]
            ]
          }
        ]
      },
      "lead": "label-v2",
      "contrary": "listing",
      "judgment": {
        "author": "fixture-auditor",
        "role": "scripted review",
        "basis": "The merchant selling the bottle claims equivalence. The panel and schedule A specify different salts and forms.",
        "assumptions": "Use the edition visible under both clocks",
        "uncertainty": "Synthetic sources only. No independent quality review.",
        "use": "restricted comparison only",
        "disposition": "provisional",
        "support": {
          "kind": "support_set",
          "id": "support/comparison/cp4-2",
          "version": "research-core.support_set.v2",
          "digest": "sha256:7bd42262bb00b09016c4d7906abf3e0e384946314a7294ca7311ee01f3b4a42a",
          "tenant": "A",
          "binding": "biotech"
        }
      },
      "gap": {
        "id": "trial-gap",
        "question": "trial-equivalence",
        "textHits": 10,
        "retrievalAbstained": false,
        "exactHits": 0,
        "claim": "withheld"
      },
      "miss": {
        "id": "trial-gap",
        "question": "trial-equivalence",
        "domain": "biotech",
        "tenant": "A",
        "at": "2026-05-04",
        "known": "2026-05-04",
        "channel": "text",
        "kinds": [
          "raw"
        ],
        "runId": "sha256:522eec943e10eb45a0471ee0d8c74f0eff0178597ca5caf972424509a92d4508",
        "packet": "sha256:6fa25214906027371ae499dc193dc2ab7c2f488609e84d96477bf3aef7b86b3e",
        "abstain": null,
        "lookups": 11,
        "ranked": [
          {
            "source": "active",
            "rank": 1,
            "projection": "active/raw",
            "quoteDigest": "sha256:f61e35547145a6282f439c0236155c1e0d79f16e9cb45b0eb30d5c130b2355da",
            "channels": [
              [
                "fts",
                1,
                0.2857142857142857,
                0.09090909090909091,
                null
              ]
            ]
          },
          {
            "source": "label-v2",
            "rank": 2,
            "projection": "label-v2/raw",
            "quoteDigest": "sha256:6b94139feebe0092cc2d9a3520112c16fda31a81c232ab43f956a10f67e7a5d0",
            "channels": [
              [
                "fts",
                2,
                0.2857142857142857,
                0.08333333333333333,
                null
              ]
            ]
          },
          {
            "source": "material",
            "rank": 3,
            "projection": "material/raw",
            "quoteDigest": "sha256:a1c97a930340e021695395b1894e8f55fede65951eb199f36c87f15fcc0256de",
            "channels": [
              [
                "fts",
                3,
                0.2857142857142857,
                0.07692307692307693,
                null
              ]
            ]
          },
          {
            "source": "variant",
            "rank": 4,
            "projection": "variant/raw",
            "quoteDigest": "sha256:c435e62d18934a91e7b59aa1adb2c9c24061b558ca9d39f5c780f8a94a44b515",
            "channels": [
              [
                "fts",
                4,
                0.2857142857142857,
                0.07142857142857142,
                null
              ]
            ]
          },
          {
            "source": "citrate",
            "rank": 5,
            "projection": "citrate/raw",
            "quoteDigest": "sha256:c72736cbc094d3c3fc28548cd4d20a9b903efd9de653fe033487017e45f50098",
            "channels": [
              [
                "fts",
                5,
                0.14285714285714285,
                0.06666666666666667,
                null
              ]
            ]
          },
          {
            "source": "compound",
            "rank": 6,
            "projection": "compound/raw",
            "quoteDigest": "sha256:a193ccd0e46c7541bfbc4ee180e2e6affd1f85ba7837e0b1dfc81b8f8bcb967f",
            "channels": [
              [
                "fts",
                6,
                0.14285714285714285,
                0.0625,
                null
              ]
            ]
          },
          {
            "source": "endpoint",
            "rank": 7,
            "projection": "endpoint/raw",
            "quoteDigest": "sha256:b34822d9822a76d2821a480262c00e779ce914041f9fcec730523364998e1a08",
            "channels": [
              [
                "fts",
                7,
                0.14285714285714285,
                0.058823529411764705,
                null
              ]
            ]
          },
          {
            "source": "intervention",
            "rank": 8,
            "projection": "intervention/raw",
            "quoteDigest": "sha256:c0eee9b018b9691285f716ba0ff95411e433c073c8360cd4d75cace1ea5b6ac2",
            "channels": [
              [
                "fts",
                8,
                0.14285714285714285,
                0.05555555555555555,
                null
              ]
            ]
          },
          {
            "source": "listing",
            "rank": 9,
            "projection": "listing/raw",
            "quoteDigest": "sha256:c1f26675841a95fb6dd5cc20d42e0e9715bb1dc3921420964688789287472d43",
            "channels": [
              [
                "fts",
                9,
                0.14285714285714285,
                0.05263157894736842,
                null
              ]
            ]
          },
          {
            "source": "placebo",
            "rank": 10,
            "projection": "placebo/raw",
            "quoteDigest": "sha256:117c3a48570884955cdeaa1d550e37fa0392fbf9075ff553af33c16df049ca68",
            "channels": [
              [
                "fts",
                10,
                0.14285714285714285,
                0.05,
                null
              ]
            ]
          }
        ]
      },
      "checklist": [
        [
          "Integrity",
          "12 distinct captures, exact byte selectors"
        ],
        [
          "Support",
          "declared, material, basis, studied, comparator, endpoint, comparison"
        ],
        [
          "Attribution",
          "Glen Mineral · 60 capsules · label rev 2"
        ],
        [
          "Authority",
          "Provisional fixture. John retains approval. KS admission pending."
        ],
        [
          "Coverage",
          "7 matched after correction"
        ],
        [
          "Challenge",
          "The merchant selling the bottle claims equivalence. The panel and schedule A specify different salts and forms."
        ]
      ],
      "comparisons": [
        {
          "id": "substance",
          "question": "compound-identity",
          "channel": "exact",
          "targets": [
            "material",
            "compound"
          ],
          "ranks": [
            1,
            null
          ],
          "recallAt10": 0.5,
          "opens": 1,
          "lookups": 2,
          "packet": "sha256:d862de5562cd9bd4184a617ce1ad07f0b79136c68a28e5913ecc2b7a65978369"
        },
        {
          "id": "substance",
          "question": "compound-identity",
          "channel": "text",
          "targets": [
            "material",
            "compound"
          ],
          "ranks": [
            null,
            null
          ],
          "recallAt10": 0,
          "opens": 0,
          "lookups": 1,
          "packet": "sha256:fde7e6efef0af7739068332be79d783346088387a2d3231a8b36ee6cdb2644bf"
        },
        {
          "id": "substance",
          "question": "compound-identity",
          "channel": "relationship",
          "targets": [
            "material",
            "compound"
          ],
          "ranks": [
            1,
            2
          ],
          "recallAt10": 1,
          "opens": 2,
          "lookups": 3,
          "packet": "sha256:55a0b22a69fef62ee0b51a766e89fc89649260c2354907c39dfc368b323d6c81"
        }
      ],
      "held": {
        "revision": {
          "revision": "answer/held",
          "body": "sha256:e181b2cba9f65b7fffdaf6b3e30444e4cf2a2d154f137aa39363ac56562dcb08",
          "bundle": "sha256:daba930c7beeedbd1d49c28efd5ed2e298fbc62a8942b94c0631cdfa41922895"
        },
        "omitted": "material",
        "statement": "Revision 2 uses unbuffered magnesium bisglycinate.",
        "census": {
          "ok": true,
          "outcome": {
            "bodyDigest": "sha256:e181b2cba9f65b7fffdaf6b3e30444e4cf2a2d154f137aa39363ac56562dcb08",
            "producerInventory": {
              "kind": "artifact",
              "id": "answer/held/ledger",
              "version": "cp4.bytes.v1",
              "digest": "sha256:e59e61bec36a45b248f9340965c513fc0aa8efc41c40e952057d9ea4f81d0a99",
              "tenant": "A",
              "binding": "biotech"
            },
            "auditorInventory": {
              "kind": "artifact",
              "id": "scan",
              "version": "cp4.bytes.v1",
              "digest": "sha256:624a7a7b4f060e652ff79031c60df51d5240f38cd26aca6a780539af771b48a0",
              "tenant": "A",
              "binding": "biotech"
            },
            "discoveredOccurrences": [
              "scan/0",
              "scan/1",
              "scan/2",
              "scan/3",
              "scan/4",
              "scan/5",
              "scan/6"
            ],
            "structuralCoverage": {
              "totalUnits": 7,
              "factualUnits": 7,
              "coveredFactualUnits": 6,
              "uncoveredFactual": [
                "findings/b1"
              ],
              "excluded": [],
              "misplaced": [],
              "explainedUnits": []
            },
            "reconciliation": {
              "matched": 6,
              "unexplainedProducerOnly": [],
              "unexplainedAuditorOnly": [
                "scan/1"
              ],
              "assertionDisagreements": [],
              "explained": []
            },
            "screening": [],
            "recall": {
              "label": "unmeasured",
              "reason": "Fixture grammar only"
            }
          },
          "holds": [
            "unexplained_auditor_only",
            "uncovered_factual_unit"
          ]
        },
        "missingJudgment": "declared"
      },
      "revisions": [
        {
          "revision": "answer/1",
          "body": "Revision 1 declares 80 mg magnesium from citrate per two capsules.",
          "hash": "sha256:4813755c766c79098c32fc08870eeaf3a47766bf84f4dfe07c253c1a8dcc3ad4",
          "bundle": "sha256:4edddb9ce889915e614a6d6e6aa9cee02db6b127742d8c6e774ceb5f8c39ea0a",
          "selection": "sha256:6e7216dfb9846096b4a95550635fbd081e6c885f14555e2e92a13778970380f9",
          "span": {
            "basis": "utf16-code-units-v1",
            "start": 0,
            "end": 66
          },
          "anchor": {
            "type": "text",
            "line": 1
          },
          "assertion": "declared/cp4-1",
          "support": "sha256:e17089aaec4e77fb9e42b45caca3bdff68a689e1975b4dc06d585bc73001b16f",
          "opened": [
            {
              "case": "old-label",
              "packet": "sha256:ca63d206cd067fc4a1528960309ebb49693542e53584025f8e608b5f2804f5eb",
              "rank": 1,
              "source": "label-v1",
              "role": "required"
            }
          ]
        },
        {
          "revision": "answer/2",
          "body": "Glen Mineral revision 2 lists 100 mg elemental magnesium from bisglycinate per two capsules.\nRevision 2 uses unbuffered magnesium bisglycinate.\nElemental magnesium and whole chelate mass have different bases.\nThe LANTERN-8 intervention supplied 100 mg elemental magnesium as citrate in a sachet.\nThe comparator arm used a matching placebo sachet without magnesium.\nThe trial reports a between-arm estimate for the study preparation. The prespecified measure was questionnaire change at week eight.\nThe capsule and trial sachet differ in material and delivery form.",
          "hash": "sha256:e181b2cba9f65b7fffdaf6b3e30444e4cf2a2d154f137aa39363ac56562dcb08",
          "bundle": "sha256:ad2ed072040f8a9e05958ebe51426353c1bcc55786b404fb6694cfdb01cda8a6",
          "selection": "sha256:66a02d6540667652d536242d2b29e47ce9297a9ca57de716d2b8344991da6860",
          "span": {
            "basis": "utf16-code-units-v1",
            "start": 0,
            "end": 92
          },
          "anchor": {
            "type": "text",
            "line": 1
          },
          "assertion": "declared/cp4-2",
          "support": "sha256:5d07d473b7dcf1ddefd30599f155e34776153fb09bc316b3229d86ebbbb31f94",
          "opened": [
            {
              "case": "new-label",
              "packet": "sha256:40c6d3da5701fa3f9e4de9149ac8b84afc7833d0965d2f471c7235d609e4c2ef",
              "rank": 1,
              "source": "label-v2",
              "role": "required"
            }
          ]
        },
        {
          "revision": "comparison/2",
          "body": "{\"basis\":{\"statement\":\"Elemental magnesium and whole chelate mass have different bases.\",\"value\":{\"type\":\"text\",\"value\":\"Elemental magnesium and whole chelate mass have different bases.\"}},\"comparator\":{\"statement\":\"The comparator arm used a matching placebo sachet without magnesium.\",\"value\":{\"type\":\"text\",\"value\":\"The comparator arm used a matching placebo sachet without magnesium.\"}},\"comparison\":{\"statement\":\"The capsule and trial sachet differ in material and delivery form.\",\"value\":{\"type\":\"text\",\"value\":\"The capsule and trial sachet differ in material and delivery form.\"}},\"declared\":{\"statement\":\"Glen Mineral revision 2 lists 100 mg elemental magnesium from bisglycinate per two capsules.\",\"value\":{\"amount\":\"100\",\"type\":\"quantity\",\"unit\":\"mg\"}},\"endpoint\":{\"statement\":\"The trial reports a between-arm estimate for the study preparation. The prespecified measure was questionnaire change at week eight.\",\"value\":{\"type\":\"text\",\"value\":\"The trial reports a between-arm estimate for the study preparation. The prespecified measure was questionnaire change at week eight.\"}},\"material\":{\"statement\":\"Revision 2 uses unbuffered magnesium bisglycinate.\",\"value\":{\"type\":\"text\",\"value\":\"Revision 2 uses unbuffered magnesium bisglycinate.\"}},\"studied\":{\"statement\":\"The LANTERN-8 intervention supplied 100 mg elemental magnesium as citrate in a sachet.\",\"value\":{\"amount\":\"100\",\"type\":\"quantity\",\"unit\":\"mg\"}}}",
          "hash": "sha256:247d5f1feb24fa595f94f294786b51b744551a2e0e5dcd87910995b655e3a92a",
          "bundle": "sha256:95eb49192a2e69c77720355203d6bee3f09c426c1e603e1faace2a6d348f1d7d",
          "selection": "sha256:66a02d6540667652d536242d2b29e47ce9297a9ca57de716d2b8344991da6860",
          "span": {
            "basis": "utf16-code-units-v1",
            "start": 598,
            "end": 761
          },
          "anchor": {
            "type": "structured",
            "pointer": "/declared",
            "valueType": "quantity"
          },
          "assertion": "declared/cp4-2",
          "support": "sha256:5d07d473b7dcf1ddefd30599f155e34776153fb09bc316b3229d86ebbbb31f94",
          "opened": [
            {
              "case": "new-label",
              "packet": "sha256:40c6d3da5701fa3f9e4de9149ac8b84afc7833d0965d2f471c7235d609e4c2ef",
              "rank": 1,
              "source": "label-v2",
              "role": "required"
            }
          ]
        }
      ],
      "investigation": [
        {
          "case": "old-label",
          "question": "label-edition",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:36256664d6a3db49b8d9144a8645976d37a244bd10b78b5230f843d9f66a2c1d",
          "stop": "located"
        },
        {
          "case": "new-label",
          "question": "label-edition",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:c0a34b77fa1daf91def5bd57e0075164cab302c63e5913a0c6845f18a3376013",
          "stop": "located"
        },
        {
          "case": "substance",
          "question": "compound-identity",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:12e238c91442b945a5ee7f567562df39fccd8e8124c4d478f2ae79a0109ce10f",
          "stop": "located"
        },
        {
          "case": "salt",
          "question": "compound-basis",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:beebe336f13cb3de7f6b667a8c1497af96f558ed46ec9890d1c46401084f5c22",
          "stop": "located"
        },
        {
          "case": "label-trial",
          "question": "trial-equivalence",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [
            "declared/cp4-2",
            "studied/cp4-2",
            "material/cp4-2"
          ],
          "receipt": "sha256:de5ad4ceb1e562f66d01b4e73ba26739097c1f1709179ef516c0277b1455ed70",
          "stop": "located"
        },
        {
          "case": "arm",
          "question": "trial-comparator",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:73cec9f1a68f68d57c30e615d74d913ac4d33c91ee3c29f6f1bd0601366ab8e0",
          "stop": "located"
        },
        {
          "case": "outcome",
          "question": "trial-endpoint",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:5f8d9bb4e8640e020aad6497506bc5e6259ebaf3c59c3bf942fe486bdee89611",
          "stop": "located"
        },
        {
          "case": "label-trial",
          "question": "trial-equivalence",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [
            "declared/cp4-2",
            "studied/cp4-2",
            "material/cp4-2"
          ],
          "receipt": "sha256:866d552f45ba5352a4bce1745b6dbbf0a70485e75e9982cc021e4f19fc58cf14",
          "stop": "located"
        },
        {
          "case": "label-trial",
          "question": "trial-equivalence",
          "accept": "Exact visible passage and resolved premises",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [
            "declared/cp4-2",
            "studied/cp4-2",
            "material/cp4-2"
          ],
          "receipt": "sha256:74ab82ad5b544c2f0cc3fe7a94c33f6c7cf19d954ec8e88b6841fccee4c4e011",
          "stop": "located"
        },
        {
          "case": "trial-gap",
          "question": "trial-equivalence",
          "accept": "Direct evidence for requested scope",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:00ac5e188c33b231e64d7e8f9d57b53c7bbdcf9de75bdefd00485d69ecf845c8",
          "stop": "unsupported"
        },
        {
          "case": "trial-gap",
          "question": "trial-equivalence",
          "accept": "Direct evidence for requested scope",
          "overturn": "Newer applicable primary record or loss of access",
          "budget": {
            "searches": 1,
            "opens": 10
          },
          "dependencies": [],
          "receipt": "sha256:1e0cc7763380513eb586dd5082fe7bd9518b1be70a7d4e1f1aa0c955dce98eeb",
          "stop": "top evidence matches 0 query terms; 2 required"
        }
      ],
      "before": {
        "schemaVersion": "research-core.assertion.v2",
        "id": "declared/cp4-1",
        "tenant": "A",
        "binding": "biotech",
        "logicalId": "declared",
        "proposition": "Revision 1 declares 80 mg magnesium from citrate per two capsules.",
        "kind": "source_report",
        "value": {
          "type": "quantity",
          "amount": "80",
          "unit": "mg"
        },
        "subject": "GLEN-60",
        "object": null,
        "qualifiers": {
          "profile": "scientific.v2",
          "entity": "GLEN-60",
          "population": null,
          "time": {
            "from": "2026-04-01T00:00:00Z",
            "to": null,
            "asOf": "2026-05-02T00:00:00Z"
          },
          "unit": "mg",
          "jurisdiction": null,
          "baseline": null,
          "negation": false,
          "modality": "asserted",
          "comparison": null,
          "claimClass": "source_report",
          "studyDesign": null,
          "species": null,
          "intervention": null,
          "comparator": null,
          "endpoint": null,
          "sampleSize": null,
          "effectMeasure": null,
          "followUp": null,
          "causalClaim": "none",
          "appraisalDomain": null,
          "appraisalJudgment": null
        },
        "riskReasons": [],
        "producer": {
          "kind": "standalone",
          "installationId": "offline",
          "applicationId": "biotech",
          "tenantId": "A",
          "issuer": "fixture",
          "subject": "script",
          "mission": null,
          "recoveryAuthorityRef": null,
          "invocationId": "cp4/old-label/declared",
          "authenticatedAt": "2026-05-02T00:00:00Z"
        },
        "premises": []
      },
      "after": {
        "schemaVersion": "research-core.assertion.v2",
        "id": "declared/cp4-2",
        "tenant": "A",
        "binding": "biotech",
        "logicalId": "declared",
        "proposition": "Glen Mineral revision 2 lists 100 mg elemental magnesium from bisglycinate per two capsules.",
        "kind": "source_report",
        "value": {
          "type": "quantity",
          "amount": "100",
          "unit": "mg"
        },
        "subject": "GLEN-60",
        "object": null,
        "qualifiers": {
          "profile": "scientific.v2",
          "entity": "GLEN-60",
          "population": null,
          "time": {
            "from": "2026-05-01T00:00:00Z",
            "to": null,
            "asOf": "2026-05-04T00:00:00Z"
          },
          "unit": "mg",
          "jurisdiction": null,
          "baseline": null,
          "negation": false,
          "modality": "asserted",
          "comparison": null,
          "claimClass": "source_report",
          "studyDesign": null,
          "species": null,
          "intervention": null,
          "comparator": null,
          "endpoint": null,
          "sampleSize": null,
          "effectMeasure": null,
          "followUp": null,
          "causalClaim": "none",
          "appraisalDomain": null,
          "appraisalJudgment": null
        },
        "riskReasons": [],
        "producer": {
          "kind": "standalone",
          "installationId": "offline",
          "applicationId": "biotech",
          "tenantId": "A",
          "issuer": "fixture",
          "subject": "script",
          "mission": null,
          "recoveryAuthorityRef": null,
          "invocationId": "cp4/new-label/declared",
          "authenticatedAt": "2026-05-04T00:00:00Z"
        },
        "premises": []
      },
      "priorUses": [
        "answer/1/o0"
      ],
      "receipts": {
        "interrupt": "sha256:6e7216dfb9846096b4a95550635fbd081e6c885f14555e2e92a13778970380f9",
        "resume": "sha256:6e7216dfb9846096b4a95550635fbd081e6c885f14555e2e92a13778970380f9",
        "route": "sha256:c896a78e8bf999cf4190989f60f579ce4fd5c109f7c968f12c4f13ce66c3f16e",
        "preview": "sha256:dc2c32be96d3fd2d0be4441d4d6626d3c6857259598da6c90d316db58b098138",
        "reader": "sha256:40c6d3da5701fa3f9e4de9149ac8b84afc7833d0965d2f471c7235d609e4c2ef",
        "assessment": "sha256:5985c7a93bbdb29fd708b7dec03d089907ca0e37cc8eb94e32ff7d5aa89aa19f"
      },
      "failed": [
        "FORMULATION_MISMATCH",
        "NO_PEDIATRIC_EVIDENCE",
        "RETAIL_EFFICACY_WITHHELD"
      ],
      "result": {
        "label": {
          "amount": 100,
          "unit": "mg",
          "material": "bisglycinate",
          "form": "capsules"
        },
        "intervention": {
          "amount": 100,
          "unit": "mg",
          "material": "citrate",
          "form": "sachet"
        },
        "substance": "The record for magnesium bisglycinate distinguishes the glycine chelate from the citrate salt."
      },
      "findings": [
        {
          "question": "label-edition",
          "statement": "Glen Mineral revision 2 lists 100 mg elemental magnesium from bisglycinate per two capsules.",
          "links": [
            "label-v2"
          ],
          "assessment": "Reopened label-v2 for label-edition"
        },
        {
          "question": "compound-identity",
          "statement": "Revision 2 uses unbuffered magnesium bisglycinate.",
          "links": [
            "material",
            "compound"
          ],
          "assessment": "Reopened material, compound for compound-identity"
        },
        {
          "question": "compound-basis",
          "statement": "Elemental magnesium and whole chelate mass have different bases.",
          "links": [
            "label-v2",
            "material"
          ],
          "assessment": "Reopened label-v2, material for compound-basis"
        },
        {
          "question": "trial-equivalence",
          "statement": "The LANTERN-8 intervention supplied 100 mg elemental magnesium as citrate in a sachet.",
          "links": [
            "study",
            "active",
            "intervention",
            "citrate"
          ],
          "assessment": "Reopened study, active, intervention, citrate for trial-equivalence"
        },
        {
          "question": "trial-comparator",
          "statement": "The comparator arm used a matching placebo sachet without magnesium.",
          "links": [
            "placebo"
          ],
          "assessment": "Reopened placebo for trial-comparator"
        },
        {
          "question": "trial-endpoint",
          "statement": "The trial reports a between-arm estimate for the study preparation. The prespecified measure was questionnaire change at week eight.",
          "links": [
            "endpoint",
            "result"
          ],
          "assessment": "Reopened endpoint, result for trial-endpoint"
        },
        {
          "question": "trial-equivalence",
          "statement": "The capsule and trial sachet differ in material and delivery form.",
          "links": [
            "label-v2",
            "intervention",
            "listing"
          ],
          "assessment": "The merchant selling the bottle claims equivalence. The panel and schedule A specify different salts and forms."
        }
      ]
    }
  ],
  "passages": {
    "blog": {
      "quote": "The author interprets the new Standard allowance as a separate pool for every agent.",
      "locator": {
        "representationId": "8498f3d0-dc2a-5454-a3a3-daf41dfeeb9e",
        "sectionPath": [
          "Orbit community roundup · quota interpretation"
        ],
        "startOffset": 49,
        "endOffset": 133,
        "quoteDigest": "sha256:bb2d7054aeba7de68da2d82238a1ac723a3df5d3177103f65c7d4226e0c067e9"
      },
      "capture": "sha256:c68233004f5279ee5321f9f7fa3e6ace2c53e8f8e591b9dc7a0dee7a3c48af33",
      "bytes": "Orbit community roundup · quota interpretation\n\nThe author interprets the new Standard allowance as a separate pool for every agent.\n\nRecord ORB-BLOG · commentary\n",
      "title": "Orbit community roundup · quota interpretation",
      "learned": "2026-05-03",
      "effective": "2026-05-01"
    },
    "quota-may": {
      "quote": "Effective May 1, the Standard Responses API quota increases to 120 requests per minute per project. Parallel agents share this pool.",
      "locator": {
        "representationId": "1712f75b-8749-5fc4-a5de-b385b2504462",
        "sectionPath": [
          "Orbital R1 · API change notice · Standard projects"
        ],
        "startOffset": 54,
        "endOffset": 186,
        "quoteDigest": "sha256:166393c806689af1a756ddc0b1ef6c95c31f55342aa8014a8a2ef8a08f7e535e"
      },
      "capture": "sha256:35c562542f1ec787f32f6bdeaf387cc388f098055c3b1149ecba1145bb99b7d6",
      "bytes": "Orbital R1 · API change notice · Standard projects\n\nEffective May 1, the Standard Responses API quota increases to 120 requests per minute per project. Parallel agents share this pool.\n\nRecord ORB-R1 · model_offering\n",
      "title": "Orbital R1 · API change notice · Standard projects",
      "learned": "2026-05-03",
      "effective": "2026-05-01"
    },
    "sdk-pin": {
      "quote": "Loom 3.2 sends orbital-r1-2026-04-17 when the workflow pins R1. The rolling orbital-latest alias can change between runs.",
      "locator": {
        "representationId": "b881a145-694d-5bd6-a818-570917db60b1",
        "sectionPath": [
          "Loom Python SDK 3.2 · model selection"
        ],
        "startOffset": 40,
        "endOffset": 161,
        "quoteDigest": "sha256:d0d1b0c3ee168d18b047f045af74fa0034854367ef2f2eaf000377ff9ebc8bc0"
      },
      "capture": "sha256:3f7e258e52014c81d33f7cfae6da3abde59a504ae4e18e58f46c7f034b6840c5",
      "bytes": "Loom Python SDK 3.2 · model selection\n\nLoom 3.2 sends orbital-r1-2026-04-17 when the workflow pins R1. The rolling orbital-latest alias can change between runs.\n\nRecord LOOM-3.2 · sdk_changelog\n",
      "title": "Loom Python SDK 3.2 · model selection",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "sdk-retry": {
      "quote": "A 429 response retries twice by default. Set max_retries=0 when the workflow owns backoff and reuse the request key on resume.",
      "locator": {
        "representationId": "1ad581d9-5961-5363-a488-2d4319235980",
        "sectionPath": [
          "Loom Python SDK 3.2 · retry policy"
        ],
        "startOffset": 37,
        "endOffset": 163,
        "quoteDigest": "sha256:ec692b5326199f7da0142174beaa3e65ffd4c5a8d33c1d7b5435d1ab28159285"
      },
      "capture": "sha256:a6afb209d827abc403c07aa4690828d2263554cca487b7bf23ad58b1b1b519cb",
      "bytes": "Loom Python SDK 3.2 · retry policy\n\nA 429 response retries twice by default. Set max_retries=0 when the workflow owns backoff and reuse the request key on resume.\n\nRecord LOOM-3.2 · sdk_reference\n",
      "title": "Loom Python SDK 3.2 · retry policy",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "runbook": {
      "quote": "The coordinator checkpoints the tool call ID before handing off. On resume the worker looks up the receipt before dispatching the tool again.",
      "locator": {
        "representationId": "67b5abb4-fa97-5443-ab79-11c7a3778c40",
        "sectionPath": [
          "Weave agent orchestration · recovery after handoff"
        ],
        "startOffset": 53,
        "endOffset": 194,
        "quoteDigest": "sha256:dcd06582966554f6464be2f2d569ed5db27378c6004344138fbbcc0b11f726d6"
      },
      "capture": "sha256:59dacc0a30240414ce5273b8f038e1a4570377df7ee913b33d83b3a9131ef416",
      "bytes": "Weave agent orchestration · recovery after handoff\n\nThe coordinator checkpoints the tool call ID before handing off. On resume the worker looks up the receipt before dispatching the tool again.\n\nRecord WEAVE-7 · workflow\n",
      "title": "Weave agent orchestration · recovery after handoff",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "fanout": {
      "quote": "Two specialist agents share a single project token bucket. The parent queues requests until the server delay expires.",
      "locator": {
        "representationId": "12fd1eec-6927-57b7-a47b-c9447bf4abe4",
        "sectionPath": [
          "Weave orchestration · parallel branches"
        ],
        "startOffset": 42,
        "endOffset": 159,
        "quoteDigest": "sha256:9bb50157d3d06578f46d0143bcbfc1e8e9f410afb55a6eddd3762b053b96b6ee"
      },
      "capture": "sha256:b988b53ea883ade3352b219ec219037bf15139f82913df0004b69f766e4b0a6a",
      "bytes": "Weave orchestration · parallel branches\n\nTwo specialist agents share a single project token bucket. The parent queues requests until the server delay expires.\n\nRecord WEAVE-7 · workflow\n",
      "title": "Weave orchestration · parallel branches",
      "learned": "2026-05-03",
      "effective": "2026-05-01"
    },
    "quota-apr": {
      "quote": "The Standard project pool allows 60 requests per minute across all agents using the pinned R1 model.",
      "locator": {
        "representationId": "8d97a575-1bb4-572f-a8c9-5d857b9b4f04",
        "sectionPath": [
          "Orbital R1 · Responses API · April quota"
        ],
        "startOffset": 44,
        "endOffset": 144,
        "quoteDigest": "sha256:37751dbe4bcea7034f77afd4be8942a0a3ea534fb942604b793714b1fdf3a1ac"
      },
      "capture": "sha256:1de3790e86036469365c19a7faea3f2f42484c9e82bf3c116277829a96de987f",
      "bytes": "Orbital R1 · Responses API · April quota\n\nThe Standard project pool allows 60 requests per minute across all agents using the pinned R1 model.\n\nRecord ORB-R1 · model_offering\n",
      "title": "Orbital R1 · Responses API · April quota",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "listing": {
      "quote": "The seller describes the bottle as the exact formula evaluated in trial LANTERN-8.",
      "locator": {
        "representationId": "04209d0d-1cf4-5d08-a296-4c6294d7a876",
        "sectionPath": [
          "Retail listing · Glen Mineral"
        ],
        "startOffset": 32,
        "endOffset": 114,
        "quoteDigest": "sha256:c1f26675841a95fb6dd5cc20d42e0e9715bb1dc3921420964688789287472d43"
      },
      "capture": "sha256:919a074569bdb45fbdd8020a5ebb74d52cade13711c854361485c15b8931a23b",
      "bytes": "Retail listing · Glen Mineral\n\nThe seller describes the bottle as the exact formula evaluated in trial LANTERN-8.\n\nRecord GLEN-LIST · MerchantListing\n",
      "title": "Retail listing · Glen Mineral",
      "learned": "2026-05-03",
      "effective": "2026-05-01"
    },
    "label-v2": {
      "quote": "Serving size 2 capsules. Magnesium 100 mg per serving from magnesium bisglycinate. The declared amount is elemental magnesium.",
      "locator": {
        "representationId": "fd9c867a-fbf1-5f7e-a935-89fcd122c1f4",
        "sectionPath": [
          "Glen Mineral · 60 capsules · label rev 2"
        ],
        "startOffset": 44,
        "endOffset": 170,
        "quoteDigest": "sha256:6b94139feebe0092cc2d9a3520112c16fda31a81c232ab43f956a10f67e7a5d0"
      },
      "capture": "sha256:2e80a1d766173b40356e46f34e90875d989c182131105e12d50cf8a0cfcc2df9",
      "bytes": "Glen Mineral · 60 capsules · label rev 2\n\nServing size 2 capsules. Magnesium 100 mg per serving from magnesium bisglycinate. The declared amount is elemental magnesium.\n\nRecord GLEN-60 · LabelVersion\n",
      "title": "Glen Mineral · 60 capsules · label rev 2",
      "learned": "2026-05-03",
      "effective": "2026-05-01"
    },
    "material": {
      "quote": "The material used in revision 2 is unbuffered magnesium bisglycinate. The certificate reports mass of the entire chelate separately from elemental content.",
      "locator": {
        "representationId": "dd6175f1-382e-5e50-acd3-2e1afcbad274",
        "sectionPath": [
          "Ingredient specification · GM-BG"
        ],
        "startOffset": 35,
        "endOffset": 190,
        "quoteDigest": "sha256:a1c97a930340e021695395b1894e8f55fede65951eb199f36c87f15fcc0256de"
      },
      "capture": "sha256:e6304792130844573f5761602f00c977b93a06781482f532db63ef6e74be77db",
      "bytes": "Ingredient specification · GM-BG\n\nThe material used in revision 2 is unbuffered magnesium bisglycinate. The certificate reports mass of the entire chelate separately from elemental content.\n\nRecord GM-BG · IngredientMaterial\n",
      "title": "Ingredient specification · GM-BG",
      "learned": "2026-05-03",
      "effective": "2026-05-01"
    },
    "compound": {
      "quote": "The record for magnesium bisglycinate distinguishes the glycine chelate from the citrate salt.",
      "locator": {
        "representationId": "83e7260b-fd79-592c-a690-0a1c12cec042",
        "sectionPath": [
          "Compound register · BG-REF"
        ],
        "startOffset": 29,
        "endOffset": 123,
        "quoteDigest": "sha256:a193ccd0e46c7541bfbc4ee180e2e6affd1f85ba7837e0b1dfc81b8f8bcb967f"
      },
      "capture": "sha256:184222edfb58efdef1c66eb6864e0feaa6e566cec9cf565d8a46b8646f8ea1a2",
      "bytes": "Compound register · BG-REF\n\nThe record for magnesium bisglycinate distinguishes the glycine chelate from the citrate salt.\n\nRecord BG-REF · ChemicalSubstance\n",
      "title": "Compound register · BG-REF",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "study": {
      "quote": "This randomized, masked eight-week trial compared a single-ingredient mineral preparation with placebo in adults. The registry does not name a retail brand.",
      "locator": {
        "representationId": "08256a59-c175-5edf-a388-beadd2400c0d",
        "sectionPath": [
          "LANTERN-8 · registry record"
        ],
        "startOffset": 30,
        "endOffset": 186,
        "quoteDigest": "sha256:99b185902a64bc865f704604ae35342e85d67fb24b3036f1cf25d616b632ad56"
      },
      "capture": "sha256:d1d5a7eea8bc3975364262d2e187b0e7e3f6d0627c40d0d058602cab464e9610",
      "bytes": "LANTERN-8 · registry record\n\nThis randomized, masked eight-week trial compared a single-ingredient mineral preparation with placebo in adults. The registry does not name a retail brand.\n\nRecord LANTERN-8 · Study\n",
      "title": "LANTERN-8 · registry record",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "active": {
      "quote": "Participants assigned to arm A received study sachets for eight weeks. The intervention specification is in schedule A.",
      "locator": {
        "representationId": "534e41ff-0207-5848-a589-5f09590ab76b",
        "sectionPath": [
          "LANTERN-8 · arm A"
        ],
        "startOffset": 20,
        "endOffset": 139,
        "quoteDigest": "sha256:f61e35547145a6282f439c0236155c1e0d79f16e9cb45b0eb30d5c130b2355da"
      },
      "capture": "sha256:16552865a64ded3f08e98d97135f060322a0484626cce505255fd71948c211aa",
      "bytes": "LANTERN-8 · arm A\n\nParticipants assigned to arm A received study sachets for eight weeks. The intervention specification is in schedule A.\n\nRecord LT8-A · StudyArm\n",
      "title": "LANTERN-8 · arm A",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "intervention": {
      "quote": "The intervention supplied 100 mg elemental magnesium as magnesium citrate in a sachet. No bisglycinate product was tested.",
      "locator": {
        "representationId": "58900d08-51d3-58ff-a91a-189b1bb5b27f",
        "sectionPath": [
          "LANTERN-8 · schedule A · trial intervention"
        ],
        "startOffset": 47,
        "endOffset": 169,
        "quoteDigest": "sha256:c0eee9b018b9691285f716ba0ff95411e433c073c8360cd4d75cace1ea5b6ac2"
      },
      "capture": "sha256:9cedd3eae99bb329f57d16d611fef01655b3e75ef1e5a87e040ea51896018f41",
      "bytes": "LANTERN-8 · schedule A · trial intervention\n\nThe intervention supplied 100 mg elemental magnesium as magnesium citrate in a sachet. No bisglycinate product was tested.\n\nRecord LT8-C · InterventionComponent\n",
      "title": "LANTERN-8 · schedule A · trial intervention",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "citrate": {
      "quote": "The study lot contained magnesium citrate powder with no branded excipients.",
      "locator": {
        "representationId": "79044997-3066-5593-a2e6-0392f4fda2cd",
        "sectionPath": [
          "Trial material specification · CIT-REF"
        ],
        "startOffset": 41,
        "endOffset": 117,
        "quoteDigest": "sha256:c72736cbc094d3c3fc28548cd4d20a9b903efd9de653fe033487017e45f50098"
      },
      "capture": "sha256:be7559a64c631fecdde3f1378283a69b4f729c7a1d1a8c6709c41ff59df4a6f0",
      "bytes": "Trial material specification · CIT-REF\n\nThe study lot contained magnesium citrate powder with no branded excipients.\n\nRecord CIT-REF · IngredientMaterial\n",
      "title": "Trial material specification · CIT-REF",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "placebo": {
      "quote": "The comparator was a matching placebo sachet without a magnesium ingredient.",
      "locator": {
        "representationId": "17409511-5a65-57df-a183-7e20d45d1aa2",
        "sectionPath": [
          "LANTERN-8 · arm P"
        ],
        "startOffset": 20,
        "endOffset": 96,
        "quoteDigest": "sha256:117c3a48570884955cdeaa1d550e37fa0392fbf9075ff553af33c16df049ca68"
      },
      "capture": "sha256:af76ce6c37935b226245aeca9ce062d70e457c1ed0389e157fbb9a1b50dcb906",
      "bytes": "LANTERN-8 · arm P\n\nThe comparator was a matching placebo sachet without a magnesium ingredient.\n\nRecord LT8-P · StudyArm\n",
      "title": "LANTERN-8 · arm P",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "endpoint": {
      "quote": "The prespecified endpoint was change in a questionnaire score at week eight. Biomarker changes were exploratory.",
      "locator": {
        "representationId": "26a9b02c-1b8b-5481-ad40-8df51c353152",
        "sectionPath": [
          "Protocol · primary outcome"
        ],
        "startOffset": 29,
        "endOffset": 141,
        "quoteDigest": "sha256:b34822d9822a76d2821a480262c00e779ce914041f9fcec730523364998e1a08"
      },
      "capture": "sha256:f4c0f53ecb5feff5e203775e11ce3e8f980434e3dd444ed4a305861cb9f892e5",
      "bytes": "Protocol · primary outcome\n\nThe prespecified endpoint was change in a questionnaire score at week eight. Biomarker changes were exploratory.\n\nRecord LT8-O · OutcomeDefinition\n",
      "title": "Protocol · primary outcome",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "result": {
      "quote": "The report lists the between-arm estimate and its uncertainty for the study preparation only. It contains no retail product subgroup.",
      "locator": {
        "representationId": "edb119ad-a4d3-58f9-a167-455281232e98",
        "sectionPath": [
          "LANTERN-8 · statistical report"
        ],
        "startOffset": 33,
        "endOffset": 166,
        "quoteDigest": "sha256:b339c03c8d5b8fd63ee917f61239fa478bd63c0eb4322e42ba5454bcd063e507"
      },
      "capture": "sha256:8868b0c91231e8709109eb3d3835c8590b5b48d1756cb5ea90da01ee93f9ce88",
      "bytes": "LANTERN-8 · statistical report\n\nThe report lists the between-arm estimate and its uncertainty for the study preparation only. It contains no retail product subgroup.\n\nRecord LT8-R · StudyResult\n",
      "title": "LANTERN-8 · statistical report",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    },
    "label-v1": {
      "quote": "Serving size 2 capsules. Magnesium 80 mg per serving from magnesium citrate.",
      "locator": {
        "representationId": "f9811b8d-368a-57c8-a00d-a950a201bc3a",
        "sectionPath": [
          "Glen Mineral · 60 capsules · label rev 1"
        ],
        "startOffset": 44,
        "endOffset": 120,
        "quoteDigest": "sha256:37a1c670e199faea00938566e28caa5126d769b629c6f780fc2aa51b5076b9c0"
      },
      "capture": "sha256:2f60875b984016591be797bfc9b3cdb333bcaa8275b7b9706866991e4329c2ab",
      "bytes": "Glen Mineral · 60 capsules · label rev 1\n\nServing size 2 capsules. Magnesium 80 mg per serving from magnesium citrate.\n\nRecord GLEN-60 · LabelVersion\n",
      "title": "Glen Mineral · 60 capsules · label rev 1",
      "learned": "2026-04-02",
      "effective": "2026-04-01"
    }
  },
  "refs": [
    {
      "ref": "instruction_part:source-evidence@1",
      "hash": "sha256:0a6bf299f8a292992076b57ce8edcfba02992412558bbde19d21c48862036e92"
    },
    {
      "ref": "agent_profile:release-research@1",
      "hash": "sha256:f2ff8516dd6cc5c6d5cdfb3260a685c7a8e2e5b9974ca753ae38b7767ce82799"
    },
    {
      "ref": "harness_profile:release-worker@1",
      "hash": "sha256:4bf6f3de1c09a5aee49d2334ec2da95605e1052083910936b5fa2272e3ce7232"
    },
    {
      "ref": "workflow_profile:release-workflow@1",
      "hash": "sha256:99dbe3177a529008c95e2bba0ed91cccd98f7a8c11bdc71d3004d67d0050cd79"
    },
    {
      "ref": "transfer_profile:release-transfer@1",
      "hash": "sha256:3b04df07cefcf0fe7de8d7d2650209b1ffb3593732014b69efcbf2d6920b3734"
    }
  ],
  "inherited": {
    "workflow": {
      "transfer.profile": "transfer_profile:release-transfer@1"
    },
    "model": "model:release-worker@1",
    "hooks": [
      {
        "use": "hook:protect-releases@1",
        "on": "before_file_edit",
        "match": "/sources/*"
      }
    ],
    "harness": {
      "settings": {
        "provider": "provider:deep_agents@0.7.43"
      },
      "features": [
        {
          "key": "todo_list"
        },
        {
          "key": "model_call_limit",
          "params": {
            "run_limit": 12
          }
        }
      ]
    }
  },
  "overrides": {
    "model": "scripted only",
    "provider": "in-process deterministic fixture",
    "harness": {
      "tools": true,
      "skills": true,
      "network": false,
      "sandbox": "read-only",
      "location": "in-process"
    },
    "standing": "One scoped question and explicit selection",
    "capabilitiesReplaced": [
      "skill:conflict-report@1",
      "mcp_server:release-reader@1",
      "mcp_server:release-corrections@1"
    ],
    "toolSelection": "Checkpoint 0 job grants intersected with checkpoint 1 read tools. Local doubles for preview and ranking.",
    "cliConnection": "none"
  },
  "aiProof": {
    "installed": {
      "tenant": "A",
      "application": "ai-engineer",
      "binding": "aiengineer-postgres",
      "release": "0.12.0",
      "schemaHead": "20261120120000",
      "ports": [
        "officialRead",
        "recordedRead",
        "schemaWorkspace",
        "reportProjection",
        "rank",
        "apply"
      ]
    },
    "proofs": [
      {
        "port": "officialRead",
        "version": "lab@1",
        "inputDigest": "sha256:8c21400d2328ef9e521a1918b3702abe60724ca970b9d5abd3a0acb8d902df2c",
        "resultDigest": "sha256:0fe9cca9063f2489d5b395f33844cec2d7f52626df9ef010e7548e440e585a4e",
        "replay": "identical",
        "negative": [
          "application",
          "tenant",
          "binding",
          "schemaHead",
          "release",
          "revoked port"
        ],
        "proofDigest": "sha256:163de104ed02f7e461e2a921f06a55dda5f2a2e01dc87410c0893fceab3ca31e"
      },
      {
        "port": "recordedRead",
        "version": "lab@1",
        "inputDigest": "sha256:2f38036b7f334bce3e7fd427471fe4d0b715ba432ba6e153179c655678ee3334",
        "resultDigest": "sha256:e3e99fa8354b70e0794a05aa35924c892a18b7a8714dd249286968b185441e51",
        "replay": "identical",
        "negative": [
          "application",
          "tenant",
          "binding",
          "schemaHead",
          "release",
          "revoked port"
        ],
        "proofDigest": "sha256:d80b43cb3a3c82e236bda8605bb31598e98734a9a010e14f04aa95f39b1899e3"
      },
      {
        "port": "schemaWorkspace",
        "version": "lab@1",
        "inputDigest": "sha256:c1447524595670a6be247792910714a502f52cc6bdcb4e47653b577c52fcf283",
        "resultDigest": "sha256:3b25cb5b805e3f798db3f0778f5726152ad18cee9f7a186b0caba50b56b4e38d",
        "replay": "identical",
        "negative": [
          "application",
          "tenant",
          "binding",
          "schemaHead",
          "release",
          "revoked port"
        ],
        "proofDigest": "sha256:68386c0f218e5b7c3a90f256eb189e802eafa1987fada424fe993dca5074abfe"
      },
      {
        "port": "reportProjection",
        "version": "lab@1",
        "inputDigest": "sha256:abc694465c07008b1d2408b82bfd24de10720fcf782e92754a21c77be09fd411",
        "resultDigest": "sha256:f4ec06f7d6c4c5b7555379251f30d07d8332070d495a9a716ff398cc79737770",
        "replay": "identical",
        "negative": [
          "application",
          "tenant",
          "binding",
          "schemaHead",
          "release",
          "revoked port"
        ],
        "proofDigest": "sha256:1021c1375baa6cd931dd8a04fc1c65fd41bd9d1b468ee834936d5e9c24ed706a"
      },
      {
        "port": "rank",
        "version": "lab@1",
        "inputDigest": "sha256:16cdb01aef3917b894cac0fee8ddb55bb1ab925838f30a1d9ad688ce05639a33",
        "resultDigest": "sha256:b268e3568ca725209af4818a242c29cabde2288785d76b367a54235fcf0dd253",
        "replay": "identical",
        "negative": [
          "application",
          "tenant",
          "binding",
          "schemaHead",
          "release",
          "revoked port"
        ],
        "proofDigest": "sha256:29bdf2ea9f8c63c6399dfbc31931015474f47142ec97c05f90d49ebb072a87e4"
      },
      {
        "port": "apply",
        "version": "lab@1",
        "inputDigest": "sha256:1f09fad23732d4188940908541c194444cef1d137e95cea249ea63b99273930c",
        "resultDigest": "sha256:45911b0d3543460d6891de6cbb856f90b49eb85c76cd0f31b26f37ab16feac75",
        "replay": "identical",
        "negative": [
          "application",
          "tenant",
          "binding",
          "schemaHead",
          "release",
          "revoked port"
        ],
        "proofDigest": "sha256:f73bda0eb77ed813897f6c3f1c619939b390a6276e387a965d11fc03de468c99"
      }
    ]
  },
  "timing": [
    {
      "timing": "demand",
      "initialTokens": 112,
      "includingExpansionAndExample": 1821,
      "budget": 2400,
      "preview": "sha256:81f15b1acfcb39e097e1c5a0dbd36476440d3145c2d64d0e9300e8ff14c3da03",
      "writes": 0,
      "failures": [
        "LOCATOR_REQUIRED",
        "UNSUPPORTED_AMOUNT",
        "INVALID_LIMIT"
      ]
    },
    {
      "timing": "fields",
      "initialTokens": 149,
      "includingExpansionAndExample": 1858,
      "budget": 2400,
      "preview": "sha256:81f15b1acfcb39e097e1c5a0dbd36476440d3145c2d64d0e9300e8ff14c3da03",
      "writes": 0,
      "failures": [
        "LOCATOR_REQUIRED",
        "UNSUPPORTED_AMOUNT",
        "INVALID_LIMIT"
      ]
    },
    {
      "timing": "example",
      "initialTokens": 183,
      "includingExpansionAndExample": 1860,
      "budget": 2400,
      "preview": "sha256:81f15b1acfcb39e097e1c5a0dbd36476440d3145c2d64d0e9300e8ff14c3da03",
      "writes": 0,
      "failures": [
        "LOCATOR_REQUIRED",
        "UNSUPPORTED_AMOUNT",
        "INVALID_LIMIT"
      ]
    }
  ]
};
