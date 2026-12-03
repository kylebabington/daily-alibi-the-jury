import { listCases } from './caseService';

import {
    proposeCaseIdentityFromLibrary,
    type RegistryCaseRef,
} from './caseFactoryIdentity';

import type {
    CaseIdentity,
    CaseVarietyContext,
} from '../types/caseFactory';

export function getRegisteredCaseRefs(): RegistryCaseRef[] {
    return listCases().map((item) => ({
        id: item.id,
        number: item.number,
    }));
}

export function getProposedCaseIdentity(): CaseIdentity {
    return proposeCaseIdentityFromLibrary(
        getRegisteredCaseRefs()
    );
}

export function getCaseVarietyContext(): CaseVarietyContext[] {
    return listCases().map((item) => ({
        id: item.id,
        title: item.title,
        location: item.location,
        difficulty: item.difficulty,
    }));
}
