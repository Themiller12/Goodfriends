import ApiClient from './ApiClient';
import API_CONFIG from '../config/api';

export type LinkProposalField = 'email' | 'phone' | 'dateOfBirth' | 'photo';

export interface LinkProposal {
  contactId: string;
  firstName: string;
  lastName: string;
  // Informations du profil GoodFriends absentes de la fiche (`value` vide pour la photo)
  fields: {field: LinkProposalField; value: string | null}[];
}

interface ApiResult<T> {
  success: boolean;
  message?: string;
  data?: T;
}

const EP = `${API_CONFIG.ENDPOINTS.CONTACTS}?action=link-proposals`;

// Propositions de complétion d'un contact relié à un compte GoodFriends : rien n'est modifié sans l'accord de l'utilisateur.
class ContactLinkService {
  async list(): Promise<LinkProposal[]> {
    const response = await ApiClient.get<ApiResult<LinkProposal[]>>(EP);
    return response.success && response.data ? response.data : [];
  }

  async apply(contactId: string, fields: LinkProposalField[]): Promise<LinkProposalField[]> {
    const response = await ApiClient.post<ApiResult<{applied: LinkProposalField[]}>>(EP, {contactId, fields});
    if (!response.success) throw new Error(response.message || 'Impossible de compléter le contact');
    return response.data?.applied ?? [];
  }

  async dismiss(contactId: string): Promise<void> {
    const response = await ApiClient.delete<ApiResult<unknown>>(`${EP}&contactId=${encodeURIComponent(contactId)}`);
    if (!response.success) throw new Error(response.message || 'Impossible d\'ignorer la proposition');
  }
}

export default new ContactLinkService();
