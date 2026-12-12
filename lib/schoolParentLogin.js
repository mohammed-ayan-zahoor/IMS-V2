// This pilot is intentionally restricted to Sandip Sec. & Hr. Sec. School, Zhodage.
export const SCHOOL_PARENT_LOGIN_INSTITUTE_CODE = 'SVMSZ';

export function isSchoolParentLoginEnabled(institute) {
    return institute?.code === SCHOOL_PARENT_LOGIN_INSTITUTE_CODE
        && institute?.settings?.parentMobileLoginEnabled === true;
}
