import React, {useCallback, useRef, useState} from 'react';
import LinkContactModal from '../components/LinkContactModal';
import StorageService from '../services/StorageService';
import {findLinkCandidates, LinkCandidate, LinkPerson} from '../utils/friendLinking';

export type LinkChoice = {linkContactId?: string; createNew?: boolean};

/**
 * Avant d'accepter ou d'envoyer une demande d'ami : propose de relier la personne à un contact déjà créé
 * (même e-mail, téléphone ou nom). `choose` résout avec le choix, ou `null` si l'utilisateur abandonne.
 * Sans contact correspondant, aucune question n'est posée.
 */
export function useLinkContactChooser() {
  const [prompt, setPrompt] = useState<{name: string; candidates: LinkCandidate[]} | null>(null);
  const resolver = useRef<((choice: LinkChoice | null) => void) | null>(null);
  // Le contenu reste affiché pendant l'animation de fermeture de la modale
  const lastPrompt = useRef(prompt);
  if (prompt) lastPrompt.current = prompt;

  const choose = useCallback(async (person: LinkPerson, displayName: string): Promise<LinkChoice | null> => {
    let candidates: LinkCandidate[] = [];
    try {
      candidates = findLinkCandidates(await StorageService.getContacts(), person);
    } catch {
      // Contacts indisponibles : la liaison automatique du serveur (compte, e-mail, téléphone) reste active
    }
    if (candidates.length === 0) return {};
    return new Promise(resolve => {
      resolver.current = resolve;
      setPrompt({name: displayName, candidates});
    });
  }, []);

  const finish = (choice: LinkChoice | null) => {
    setPrompt(null);
    resolver.current?.(choice);
    resolver.current = null;
  };

  const shown = prompt ?? lastPrompt.current;
  const element = (
    <LinkContactModal
      visible={!!prompt}
      personName={shown?.name ?? ''}
      candidates={shown?.candidates ?? []}
      onChoose={contactId => finish(contactId ? {linkContactId: contactId} : {createNew: true})}
      onClose={() => finish(null)}
    />
  );

  return {choose, element};
}
