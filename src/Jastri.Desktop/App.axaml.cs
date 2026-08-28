using Avalonia;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.Views;

namespace Jastri.Desktop;

public partial class App : Application
{
    private const string SampleJson =
        """
        {
          "title": "My little site",
          "tagline": "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, ",
          "author": "",
          "count": 100,
          "isWeb": false
        }
        """;
    
    public override void Initialize()
    {
        AvaloniaXamlLoader.Load(this);
#if DEBUG
        this.AttachDeveloperTools();
#endif
    }

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            desktop.MainWindow = new MainWindow
            {
                DataContext = new DocumentViewModel(Document.Parse(SampleJson))
            };
        }

        base.OnFrameworkInitializationCompleted();
    }
}