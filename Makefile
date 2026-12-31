VERSION := $(shell cat VERSION 2>/dev/null)

.PHONY: all browser burp clean version

all: browser burp

browser:
	./browser/build.sh

burp:
	./burp/build.sh

version:
	@echo $(VERSION)

clean:
	rm -rf browser/build burp/build dist
