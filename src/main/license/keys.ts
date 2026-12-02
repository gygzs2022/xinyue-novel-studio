// 授权码验签用的公钥。
//
// 私钥在开发者本地（license-private.key，已 gitignore），不随软件发布。
// 所以任何人拿到这个文件也没用 —— 他没法伪造授权码，只能改代码绕过校验。
// 这也是为什么真正的护城河不是加密，而是持续更新和数据积累。
export const LICENSE_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAxTjLJTRn+7DxZYjTOdEjH686FNcIqb0QWbJZ59fhEnE=
-----END PUBLIC KEY-----`

/** 授权码前缀，用来跟别的字符串区分开，粘贴错了一眼能看出来 */
export const LICENSE_PREFIX = 'XYUE1'
