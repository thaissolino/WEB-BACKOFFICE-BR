export function lojaAberta() {
  try {
    return sessionStorage.getItem("pdv-store-id") || ""
  } catch {
    return ""
  }
}
