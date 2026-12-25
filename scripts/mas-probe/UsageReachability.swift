import Foundation

let targets: [(String, URL)] = [
    ("Claude", URL(string: "https://claude.ai/settings/usage")!),
    ("Codex", URL(string: "https://chatgpt.com/codex/settings/usage")!)
]

let config = URLSessionConfiguration.ephemeral
config.httpShouldSetCookies = false
config.timeoutIntervalForRequest = 15
config.timeoutIntervalForResource = 20
let session = URLSession(configuration: config)
let group = DispatchGroup()

for (provider, url) in targets {
    group.enter()
    session.dataTask(with: url) { _, response, error in
        defer { group.leave() }
        if let error = error as NSError? {
            print("\(provider): transport error \(error.domain) / \(error.code)")
        } else if let http = response as? HTTPURLResponse {
            print("\(provider): HTTP \(http.statusCode) [unauthenticated; quota unverified]")
        } else {
            print("\(provider): no HTTP response")
        }
    }.resume()
}

if group.wait(timeout: .now() + 25) == .timedOut {
    print("Sandbox probe timed out")
}
