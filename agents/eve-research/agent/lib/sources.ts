import { clip, fetchJson, fetchText, qs } from "./http";

/** Public scholarly, registry and regulator sources. No keys needed; NCBI_API_KEY raises PubMed limits. */

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const ncbiKey = () => (process.env.NCBI_API_KEY ? { api_key: process.env.NCBI_API_KEY } : {});

export async function pubmedSearch(input: { query: string; maxResults: number; sort: "relevance" | "pub_date"; minYear?: number; maxYear?: number }) {
  const search = await fetchJson<any>(
    `${EUTILS}/esearch.fcgi?${qs({
      db: "pubmed",
      term: input.query,
      retmax: input.maxResults,
      retmode: "json",
      sort: input.sort === "pub_date" ? "pub_date" : "relevance",
      mindate: input.minYear,
      maxdate: input.maxYear,
      datetype: input.minYear || input.maxYear ? "pdat" : undefined,
      tool: "belllabs-eve",
      ...ncbiKey(),
    })}`,
  );
  const ids: string[] = search.esearchresult?.idlist ?? [];
  const total = Number(search.esearchresult?.count ?? 0);
  if (!ids.length) return { total, results: [] };
  const summary = await fetchJson<any>(`${EUTILS}/esummary.fcgi?${qs({ db: "pubmed", id: ids.join(","), retmode: "json", ...ncbiKey() })}`);
  const results = ids.map((id) => {
    const r = summary.result?.[id] ?? {};
    return {
      pmid: id,
      title: r.title,
      journal: r.fulljournalname ?? r.source,
      pubdate: r.pubdate,
      authors: (r.authors ?? []).slice(0, 6).map((a: any) => a.name),
      pubtypes: r.pubtype ?? [],
      doi: (r.articleids ?? []).find((a: any) => a.idtype === "doi")?.value,
      url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
    };
  });
  return { total, results };
}

export async function pubmedAbstracts(pmids: string[]) {
  const xml = await fetchText(`${EUTILS}/efetch.fcgi?${qs({ db: "pubmed", id: pmids.join(","), retmode: "xml", ...ncbiKey() })}`);
  const articles = xml.split("<PubmedArticle>").slice(1);
  const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  return articles.map((a) => {
    const pmid = /<PMID[^>]*>(\d+)<\/PMID>/.exec(a)?.[1];
    const title = strip(/<ArticleTitle>([\s\S]*?)<\/ArticleTitle>/.exec(a)?.[1] ?? "");
    const abstract = [...a.matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)]
      .map((m) => {
        const label = /Label="([^"]+)"/.exec(m[1] ?? "")?.[1];
        return `${label ? `${label}: ` : ""}${strip(m[2] ?? "")}`;
      })
      .join("\n");
    const pubtypes = [...a.matchAll(/<PublicationType[^>]*>([^<]+)<\/PublicationType>/g)].map((m) => m[1]);
    const nct = [...new Set([...a.matchAll(/NCT\d{8}/g)].map((m) => m[0]))];
    const grants = [...a.matchAll(/<Agency>([^<]+)<\/Agency>/g)].map((m) => m[1]).slice(0, 5);
    const coi = strip(/<CoiStatement>([\s\S]*?)<\/CoiStatement>/.exec(a)?.[1] ?? "");
    return { pmid, title, abstract: clip(abstract, 6000), pubtypes, registryIds: nct, funding: grants, conflicts: clip(coi, 800) };
  });
}

const CTG = "https://clinicaltrials.gov/api/v2/studies";

export async function trialsSearch(input: {
  term?: string;
  intervention?: string;
  condition?: string;
  sponsor?: string;
  status?: string[];
  pageSize: number;
  pageToken?: string;
}) {
  const data = await fetchJson<any>(
    `${CTG}?${qs({
      "query.term": input.term,
      "query.intr": input.intervention,
      "query.cond": input.condition,
      "query.spons": input.sponsor,
      "filter.overallStatus": input.status?.join(","),
      pageSize: input.pageSize,
      pageToken: input.pageToken,
      countTotal: "true",
      fields:
        "NCTId,BriefTitle,OverallStatus,Phase,StudyType,EnrollmentCount,StartDate,PrimaryCompletionDate,CompletionDate,LeadSponsorName,InterventionName,Condition,HasResults,PrimaryOutcomeMeasure,DesignAllocation,DesignMasking",
    })}`,
  );
  return {
    total: data.totalCount,
    nextPageToken: data.nextPageToken,
    studies: (data.studies ?? []).map((s: any) => {
      const p = s.protocolSection ?? {};
      return {
        nctId: p.identificationModule?.nctId,
        title: p.identificationModule?.briefTitle,
        status: p.statusModule?.overallStatus,
        phase: p.designModule?.phases,
        type: p.designModule?.studyType,
        allocation: p.designModule?.designInfo?.allocation,
        masking: p.designModule?.designInfo?.maskingInfo?.masking,
        enrollment: p.designModule?.enrollmentInfo?.count,
        start: p.statusModule?.startDateStruct?.date,
        primaryCompletion: p.statusModule?.primaryCompletionDateStruct?.date,
        sponsor: p.sponsorCollaboratorsModule?.leadSponsor?.name,
        interventions: (p.armsInterventionsModule?.interventions ?? []).map((i: any) => i.name),
        conditions: p.conditionsModule?.conditions,
        primaryOutcomes: (p.outcomesModule?.primaryOutcomes ?? []).map((o: any) => o.measure),
        hasResults: s.hasResults,
        url: `https://clinicaltrials.gov/study/${p.identificationModule?.nctId}`,
      };
    }),
  };
}

export async function trialGet(nctId: string) {
  const s = await fetchJson<any>(`${CTG}/${encodeURIComponent(nctId)}`);
  const p = s.protocolSection ?? {};
  const r = s.resultsSection;
  const outcomes = (r?.outcomeMeasuresModule?.outcomeMeasures ?? []).slice(0, 12).map((o: any) => ({
    type: o.type,
    title: o.title,
    timeFrame: o.timeFrame,
    unit: o.unitOfMeasure,
    paramType: o.paramType,
    dispersionType: o.dispersionType,
    groups: (o.groups ?? []).map((g: any) => ({ id: g.id, title: g.title })),
    denoms: (o.denoms ?? []).flatMap((d: any) => (d.counts ?? []).map((c: any) => ({ group: c.groupId, n: c.value }))),
    measurements: (o.classes ?? []).flatMap((c: any) =>
      (c.categories ?? []).flatMap((cat: any) =>
        (cat.measurements ?? []).map((m: any) => ({
          group: m.groupId,
          value: m.value,
          spread: m.spread,
          lower: m.lowerLimit,
          upper: m.upperLimit,
          class: c.title,
          category: cat.title,
        })),
      ),
    ),
    analyses: (o.analyses ?? []).map((a: any) => ({
      groups: a.groupIds,
      method: a.statisticalMethod,
      pValue: a.pValue,
      estimate: a.paramValue,
      estimateType: a.paramType,
      ciLower: a.ciLowerLimit,
      ciUpper: a.ciUpperLimit,
    })),
  }));
  return {
    nctId,
    url: `https://clinicaltrials.gov/study/${nctId}`,
    title: p.identificationModule?.officialTitle ?? p.identificationModule?.briefTitle,
    status: p.statusModule?.overallStatus,
    dates: {
      start: p.statusModule?.startDateStruct?.date,
      primaryCompletion: p.statusModule?.primaryCompletionDateStruct?.date,
      completion: p.statusModule?.completionDateStruct?.date,
      firstPosted: p.statusModule?.studyFirstPostDateStruct?.date,
      resultsFirstPosted: p.statusModule?.resultsFirstPostDateStruct?.date,
    },
    sponsor: p.sponsorCollaboratorsModule?.leadSponsor?.name,
    collaborators: (p.sponsorCollaboratorsModule?.collaborators ?? []).map((c: any) => c.name),
    design: p.designModule,
    arms: (p.armsInterventionsModule?.armGroups ?? []).map((a: any) => ({ label: a.label, type: a.type, description: clip(a.description, 400), interventions: a.interventionNames })),
    interventions: (p.armsInterventionsModule?.interventions ?? []).map((i: any) => ({ type: i.type, name: i.name, description: clip(i.description, 400) })),
    eligibility: clip(p.eligibilityModule?.eligibilityCriteria, 1500),
    registeredPrimaryOutcomes: p.outcomesModule?.primaryOutcomes ?? [],
    registeredSecondaryOutcomes: (p.outcomesModule?.secondaryOutcomes ?? []).slice(0, 15),
    references: (p.referencesModule?.references ?? []).map((x: any) => ({ pmid: x.pmid, type: x.type, citation: clip(x.citation, 300) })),
    hasResults: Boolean(r),
    results: r
      ? {
          participantFlow: (r.participantFlowModule?.groups ?? []).map((g: any) => g.title),
          baselineN: (r.baselineCharacteristicsModule?.denoms ?? []).flatMap((d: any) => d.counts ?? []),
          outcomes,
          seriousAdverseEvents: r.adverseEventsModule?.eventGroups?.map((g: any) => ({ group: g.title, seriousAffected: g.seriousNumAffected, atRisk: g.seriousNumAtRisk })),
        }
      : null,
  };
}

export async function europePmcSearch(query: string, pageSize: number) {
  const data = await fetchJson<any>(
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${qs({ query, format: "json", pageSize, resultType: "lite" })}`,
  );
  return {
    total: data.hitCount,
    results: (data.resultList?.result ?? []).map((r: any) => ({
      id: r.id,
      source: r.source,
      pmid: r.pmid,
      pmcid: r.pmcid,
      doi: r.doi,
      title: r.title,
      journal: r.journalTitle,
      year: r.pubYear,
      pubType: r.pubType,
      openAccess: r.isOpenAccess === "Y",
      citedBy: r.citedByCount,
      preprint: r.source === "PPR",
    })),
  };
}

export async function openFda(endpoint: string, search: string, limit: number, count?: string) {
  const allowed = ["food/event", "food/enforcement", "device/510k", "device/event", "device/enforcement", "drug/event", "drug/label"];
  if (!allowed.includes(endpoint)) throw new Error(`endpoint must be one of ${allowed.join(", ")}`);
  const data = await fetchJson<any>(
    `https://api.fda.gov/${endpoint}.json?${qs({ search, limit: count ? undefined : limit, count, api_key: process.env.OPENFDA_API_KEY })}`,
  );
  return { meta: data.meta?.results, results: data.results?.slice(0, limit) };
}

export async function secFullText(query: string, forms?: string, startdt?: string) {
  const ua = process.env.EDGAR_IDENTITY;
  if (!ua) throw new Error("EDGAR_IDENTITY is not set on this deployment");
  const data = await fetchJson<any>(`https://efts.sec.gov/LATEST/search-index?${qs({ q: query, forms, startdt, dateRange: startdt ? "custom" : undefined })}`, {
    headers: { "user-agent": ua },
  });
  return {
    total: data.hits?.total?.value,
    hits: (data.hits?.hits ?? []).slice(0, 20).map((h: any) => ({
      form: h._source?.form,
      filed: h._source?.file_date,
      company: h._source?.display_names,
      url: `https://www.sec.gov/Archives/edgar/data/${(h._source?.ciks ?? [])[0]}/${String(h._id).split(":")[0].replace(/-/g, "")}/${String(h._id).split(":")[1] ?? ""}`,
    })),
  };
}
