import { expect, it } from 'vitest';
import { describeAgentRow } from './AgentJournal';
it('requires verified bank success',()=>{
 expect(describeAgentRow({agent:'TOOL',result:{status:'SUCCESS',verified:false}})).toContain('pas confirmée');
 expect(describeAgentRow({agent:'TOOL',result:{status:'SUCCESS',verified:true}})).toContain('appliquée et vérifiée');
});
it('distinguishes proposal and protected target',()=>{
 expect(describeAgentRow({agent:'ACTIONS_PROPOSED'})).toContain('pas encore');
 expect(describeAgentRow({agent:'ACTIONS_FILTERED',reason:'PROTECTED_IP'})).toContain('blocage est interdit');
});
