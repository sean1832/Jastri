using Avalonia;
using Avalonia.Headless;

namespace Jastri.View.Test;

/// <summary>
/// The real application, started without a screen, so views can be built and laid out in a test.
/// </summary>
/// <remarks>
/// One session for the whole test run. Avalonia holds its platform in static state, so a second
/// session in the same process would fail. Every test body runs on the session dispatcher.
/// </remarks>
public sealed class HeadlessAppFixture : IDisposable
{
    private readonly HeadlessUnitTestSession _session;

    public HeadlessAppFixture()
    {
        _session = HeadlessUnitTestSession.StartNew(typeof(Jastri.Desktop.App));
    }

    /// <summary>Runs one test body on the UI thread of the headless app.</summary>
    /// <param name="body">The test body.</param>
    public void Run(Action body)
    {
        _session.Dispatch(body, CancellationToken.None).GetAwaiter().GetResult();
    }

    public void Dispose()
    {
        _session.Dispose();
    }
}

/// <summary>Names the collection every headless view test joins, so one app serves them all.</summary>
[CollectionDefinition(Name)]
public sealed class HeadlessCollection : ICollectionFixture<HeadlessAppFixture>
{
    public const string Name = "headless app";
}
