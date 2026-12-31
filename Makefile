VERSION := $(shell cat VERSION 2>/dev/null)

.PHONY: all browser burp bundle clean version

all: bundle

bundle: browser burp
	mkdir -p dist
	cd dist && rm -f kitsune-bundle-$(VERSION).zip && zip -q kitsune-bundle-$(VERSION).zip kitsune-chrome-$(VERSION).zip kitsune-firefox-$(VERSION).xpi kitsune-burp-$(VERSION).jar
	@echo "Built:"
	@echo "  $(CURDIR)/dist/kitsune-bundle-$(VERSION).zip"

browser:
	./browser/build.sh

burp:
	./burp/build.sh

version:
	@echo $(VERSION)

clean:
	rm -rf browser/build burp/build dist
