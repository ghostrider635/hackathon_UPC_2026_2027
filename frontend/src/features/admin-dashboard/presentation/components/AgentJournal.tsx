import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { http } from '@/core/infrastructure/http-client';
import { Card } from '@/core/presentation';
const schema = z.object({ available: z.boolean(), checked_at: z.string(), mode: z.string(), analysis_count: z.number(), error: z.string().nullable(), health: z.object({ model: z.string().nullable().optional(), ollama_available: z.boolean().nullable().optional(), use_local_llm: z.boolean().nullable().optional(), simulate_bank_actions: z.boolean().nullable().optional() }), activity: z.array(z.record(z.unknown())) });
const stages: Record<string,string> = { FRAUD:'Analyse d’un paiement', CYBER:'Analyse d’une alerte de sécurité', CYBER_CONTEXT:'Rapprochement avec les alertes précédentes', LLM_CONTEXT:'Informations fournies aux agents', QWEN_INITIAL:'Première proposition de l’intelligence artificielle', GUARDRAILS:'Contrôle des règles de sécurité', ACTIONS_PROPOSED:'Mesures envisagées', ACTIONS_FILTERED:'Vérification des mesures autorisées', TOOL:'Résultat d’une intervention bancaire', FEEDBACK:'Confirmation reçue de la banque', CLIENT:'Réponse du client', TIMING:'Temps de traitement', SYSTEM:'Information technique' };
const decisions: Record<string,string> = { ALLOW:'Paiement autorisé par l’analyse ; la banque applique ses contrôles.', VERIFY:'Une confirmation du client est demandée.', SUSPEND:'Paiement mis en attente de vérification.', REJECT:'Paiement refusé.', CONTAIN:'Des mesures de protection sont envisagées.', MONITOR:'La situation reste sous surveillance.' };
export function describeAgentRow(row: Record<string,unknown>): string {
 const result = row.result as Record<string,unknown> | undefined;
 if (row.agent === 'TOOL') return result?.status === 'SUCCESS' && result?.verified === true ? 'La banque confirme que la mesure a été appliquée et vérifiée.' : result?.status === 'SIMULATED' ? 'Simulation uniquement : aucune mesure bancaire réelle.' : 'La mesure n’est pas confirmée. Consultez le résultat et les éventuelles mesures de remplacement.';
 if (row.agent === 'ACTIONS_FILTERED') return row.reason === 'PROTECTED_IP' ? 'Cette adresse est protégée : son blocage est interdit.' : row.reason === 'ACTION_COOLDOWN' ? 'Une mesure similaire a déjà été demandée récemment ; le doublon est évité.' : 'Cette mesure a été écartée par les règles de sécurité.';
 if (row.agent === 'GUARDRAILS') return Array.isArray(row.changes) && row.changes.length ? 'Les règles de sécurité ont renforcé la première évaluation de l’IA.' : 'Le contrôle des règles de sécurité est terminé.';
 if (typeof row.decision === 'string' && decisions[row.decision]) return decisions[row.decision] ?? 'Décision enregistrée.';
 if (row.agent === 'CYBER_CONTEXT') return 'Les événements reçus sont regroupés pour repérer une répétition suspecte.';
 if (row.agent === 'ACTIONS_PROPOSED') return 'Il s’agit de propositions, pas encore de mesures exécutées.';
 return 'Étape enregistrée par le moteur IA. Les détails techniques sont disponibles ci-dessous.';
}
export function AgentJournal() {
 const q = useQuery({ queryKey:['admin','agent-monitor'], queryFn:async()=>schema.parse((await http().get('/api/admin/agent-monitor',{timeout:10000})).data), refetchInterval:5000, retry:false });
 const data=q.data;
 return <Card className="mt-5 p-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">RawSecure AI · Journal des agents</h2><span className="text-xs text-muted">Actualisation toutes les 5 secondes</span></div>
  {q.isPending && <p role="status">Connexion au moteur IA…</p>}
  {q.isError && <p role="alert">Impossible d’actualiser le journal. Les informations précédentes peuvent être anciennes.</p>}
  {data && <>
   <div className="my-4 flex flex-wrap gap-4 text-sm">
    <span>Journal : {data.available ? 'connecté' : 'indisponible'}</span>
    <span>Ollama : {data.health.ollama_available === true ? 'disponible' : data.health.ollama_available === false ? 'indisponible' : 'non renseigné'}</span>
    <span>Modèle : {data.health.model ?? 'non renseigné'}</span>
    <span>Analyses : {data.health.use_local_llm === true ? 'modèle réel' : data.health.use_local_llm === false ? 'simulation' : 'mode inconnu'}</span>
    <span>Interventions : {data.health.simulate_bank_actions === false ? 'réelles' : data.health.simulate_bank_actions === true ? 'simulées' : 'mode inconnu'}</span>
    <span>{data.analysis_count} analyses enregistrées par la banque</span>
   </div>
   <p className="text-xs text-muted">Dernier contrôle : {new Date(data.checked_at).toLocaleString('fr-FR')}. Le score sur 100 est une estimation du risque, pas une probabilité certaine. Une recommandation ne prouve pas qu’une action a été exécutée.</p>
   {data.error && <p role="status" className="my-3 text-warning">{data.error}</p>}
   {!data.activity.length && <p className="py-4 text-muted">Aucun événement récent disponible dans le moteur. Son journal est réinitialisé au redémarrage ; le fil des décisions bancaires conserve les analyses enregistrées.</p>}
   <div className="mt-4 max-h-[650px] space-y-3 overflow-y-auto">
    {[...data.activity].reverse().map((row,i)=><article key={`${String(row.time)}-${i}`} className="rounded-xl border border-ink-700 p-4">
     <div className="flex flex-wrap justify-between gap-2"><h3 className="font-medium">{stages[String(row.agent)] ?? 'Événement du moteur'}</h3><time className="text-xs text-muted">{typeof row.time==='string' ? new Date(row.time).toLocaleString('fr-FR') : 'Date non renseignée'}</time></div>
     <p className="mt-2 text-sm">{describeAgentRow(row)}</p>
     {typeof row.risk_score==='number' && <p className="mt-1 text-sm">Risque estimé : {row.risk_score}/100</p>}
     <details className="mt-2 text-xs text-muted"><summary className="cursor-pointer">Voir les éléments techniques d’origine</summary><pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words">{JSON.stringify(row,null,2)}</pre></details>
    </article>)}
   </div>
  </>}
 </Card>;
}
