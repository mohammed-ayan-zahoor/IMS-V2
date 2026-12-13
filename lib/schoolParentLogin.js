// Parent mobile login pilot; each institute still needs its own enable flag.
export const SCHOOL_PARENT_LOGIN_INSTITUTE_CODES = Object.freeze(['SVMSZ', 'SVZ2', 'SVMZ']);

export function isSchoolParentLoginEnabled(institute) {
    return SCHOOL_PARENT_LOGIN_INSTITUTE_CODES.includes(institute?.code)
        && institute?.settings?.parentMobileLoginEnabled === true;
}
